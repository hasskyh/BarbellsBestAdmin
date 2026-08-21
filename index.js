import fs from 'fs';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, jidNormalizedUser, toNumber } from 'baileys';
import qrcode from 'qrcode-terminal';

import { loadEnvFile } from './lib/env.js';
import { withChatContext } from './lib/logger.js'; // also side-effecting: tees console.log/error into bot.log
import { fromRoot } from './lib/paths.js';
import { resolveWaVersion } from './lib/waVersion.js';
import { createBaileysLogger } from './lib/waLogger.js';
import { setSock, getSock } from './lib/connection.js';
import { reminders, scheduleReminder } from './lib/reminders.js';
import { recordMessage } from './lib/messageStore.js';
import { recordName } from './lib/names.js';
import { recordGroupName } from './lib/groupNames.js';
import { config } from './lib/config.js';
import { isOwner } from './lib/permissions.js';
import { setBotIdentity } from './lib/botIdentity.js';
import { getAuthorId, getAuthorPn, getChatJid, getMessageText, isGroupJid, isReactionMessage } from './lib/wa.js';
import { recordLidMapping } from './lib/lidMapping.js';
import { cachedGroupMetadata, isAnnouncementGroup, primeGroupFacts, refreshGroupMetadata } from './lib/community.js';

loadEnvFile(fromRoot('.env'));

const AUTH_DIR = fromRoot('auth');
const TRAILING_FILTER_ORDER = 90; // filters at/above this run after commands, not before

// Baileys tags a message.upsert batch's `type`, but that doesn't cleanly
// separate "genuinely new" from "backlog" — WhatsApp delivers some things
// (e.g. replies to announcements, which are explicitly muted/non-notifying)
// through a non-'notify' path even though they're live, so gating on type
// alone silently drops them. Gate on the message's own age instead, and
// dedup by ID since dropping the type gate means the same message could in
// principle be delivered more than once.
const MAX_BACKLOG_AGE_MS = 100_000;
const MAX_TRACKED_MESSAGE_IDS = 2000;
const processedMessageIds = new Set();

// Reconnect pacing. Doubling from a second up to half a minute, reset by a
// connection that actually opens, so a one-off drop still comes back promptly
// while a persistent refusal stops being a hot loop.
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const CONFLICT_RETRY_MS = 30_000; // 440: another client holds the session
let reconnectAttempts = 0;

function alreadyProcessed(id) {
    if (processedMessageIds.has(id)) return true;
    processedMessageIds.add(id);
    if (processedMessageIds.size > MAX_TRACKED_MESSAGE_IDS) {
        processedMessageIds.delete(processedMessageIds.values().next().value);
    }
    return false;
}

async function loadModules(dirName) {
    const dir = fromRoot(dirName);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
    const modules = await Promise.all(files.map((file) => import(`./${dirName}/${file}`)));
    return modules.map((m) => m.default);
}

let shuttingDown = false;

const commands = await loadModules('commands');
const gifCommand = commands.find((c) => c.name === 'gif');
const groupScopeCommands = commands.filter((c) => c.scope === 'group' && c !== gifCommand);
const anyScopeCommands = commands.filter((c) => c.scope === 'any');

const allFilters = (await loadModules('filters')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const leadingFilters = allFilters.filter((f) => (f.order ?? 0) < TRAILING_FILTER_ORDER);
const trailingFilters = allFilters.filter((f) => (f.order ?? 0) >= TRAILING_FILTER_ORDER);

console.log(`Loaded ${commands.length} commands: ${commands.map((c) => c.name).join(', ')}`);
console.log(`Loaded ${allFilters.length} filters (in order): ${allFilters.map((f) => f.name).join(', ')}`);

function isConfigEnabled(configKey) {
    return configKey == null || config[configKey] !== false;
}

// A command "counts" as recognized (blocking the gif-search fallback) purely
// by matching its trigger — independent of whether its own config toggle is
// on. Mirrors the original's static KNOWN_COMMANDS list, which never varied
// with config state: disabling a command makes it a silent no-op, not a gif
// search for its own name.
async function runCommand(command, ctx) {
    if (!isConfigEnabled(command.configKey)) return;

    const startedAt = Date.now();
    try {
        await command.handler(ctx);
    } catch (err) {
        console.error(`Command "${command.name}" threw:`, err);
    } finally {
        console.log(`Command "${command.name}" took ${Date.now() - startedAt}ms`);
    }
}

async function runFilter(filter, ctx) {
    if (!isConfigEnabled(filter.configKey)) return undefined;
    try {
        return await filter.run(ctx);
    } catch (err) {
        console.error(`Filter "${filter.name}" threw:`, err);
        return undefined;
    }
}

async function handleMessage(sock, botJid, msg) {
    // Reactions are still recorded above (recordMessage runs on every
    // message.upsert entry, this one included) but never dispatched to
    // commands/filters — several filters key purely on authorId and don't
    // look at body content, so a reaction would otherwise silently count as
    // a real message toward !liv/!pester triggers, funnyReact, livGreet, and
    // firstMessageFilter's known-member whitelisting.
    if (isReactionMessage(msg)) return;

    const jid = getChatJid(msg);
    const authorId = getAuthorId(msg);
    const body = getMessageText(msg);
    const firstWord = body.split(/\s+/)[0];
    const ctx = { sock, msg, jid, authorId, botJid, body, firstWord };

    if (body.startsWith('!')) {
        console.log('Command received:', { body, jid, authorId, isGroup: isGroupJid(jid) });
    }

    // !ping and !help work in both group and private chats — everything else
    // (commands and filters alike) is group-only
    for (const command of anyScopeCommands) {
        if (command.match(body, firstWord)) {
            await runCommand(command, ctx);
            return;
        }
    }

    // Everything below here is group-only, with one exception: the owner's DM
    // doubles as a test bench for the gif fallback, so gifs can be tried out
    // without spraying them into a real chat. Group-only commands typed there
    // are recognized and ignored rather than gif-searched, so a stray !ban in
    // the DM doesn't come back as a gif of a ban hammer.
    if (!isGroupJid(jid)) {
        if (!body.startsWith('!')) return;

        const isGroupCommand = groupScopeCommands.some((command) => command.match(body, firstWord));
        if (isGroupCommand) return;

        if (!isOwner(authorId)) {
            console.log(`Ignoring "${firstWord}" in a DM from ${authorId} — not the owner`);
            return;
        }

        if (gifCommand) await runCommand(gifCommand, ctx);
        return;
    }

    // A community's announcement chat is the admins' broadcast channel, so
    // every filter sits it out — moderating it would only ever mean policing
    // the people running the community. Commands still work there.
    const skipFilters = await isAnnouncementGroup(sock, jid);

    if (!skipFilters) {
        for (const filter of leadingFilters) {
            const result = await runFilter(filter, ctx);
            if (result?.stop) return;
        }
    }

    let matched = false;
    for (const command of groupScopeCommands) {
        if (command.match(body, firstWord)) {
            matched = true;
            await runCommand(command, ctx);
            break;
        }
    }

    if (!matched && body.startsWith('!') && gifCommand) {
        await runCommand(gifCommand, ctx);
    }

    if (!skipFilters) {
        for (const filter of trailingFilters) {
            await runFilter(filter, ctx);
        }
    }
}

async function connect() {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const version = await resolveWaVersion();

    const sock = makeWASocket({
        auth: state,
        version,
        logger: createBaileysLogger(),
        // Without this Baileys asks the server for a group's participant list
        // before every single group message, so the server sees a steady
        // stream of <iq type='get'> alongside the messages themselves. Serving
        // it from lib/community.js's cache removes all of that.
        cachedGroupMetadata
    });

    setSock(sock);
    sock.ev.on('creds.update', saveCreds);

    // Group subjects don't ride along on every message the way pushName
    // does for a sender's own name — these only fire on creation/rename, so
    // prime the cache with everything the bot's currently in once connected
    // (the same sweep also seeds which groups are community announcement
    // chats, see lib/community.js)
    sock.ev.on('groups.upsert', (groups) => {
        for (const group of groups) recordGroupName(group.id, group.subject);
    });
    sock.ev.on('groups.update', (updates) => {
        for (const update of updates) recordGroupName(update.id, update.subject);
    });

    // Somebody joined or left, so the cached participant list is stale — and a
    // stale list means a new member's messages can't be encrypted for them.
    // Fires for the bot's own removals and adds too.
    sock.ev.on('group-participants.update', ({ id }) => {
        refreshGroupMetadata(id).catch((err) => console.error('Failed to refresh group metadata:', err));
    });

    let botJid = '';

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'open') {
            botJid = jidNormalizedUser(sock.user.id);
            // Both of the bot's jids, so isBot() recognises it in lid-addressed
            // groups too — see lib/botIdentity.js
            setBotIdentity(sock.user);
            reconnectAttempts = 0; // a real connection clears the backoff
            console.log(`Spam Moderation Bot is online! (${botJid})`);
            sock.groupFetchAllParticipating()
                .then(primeGroupFacts)
                .catch((err) => console.error('Failed to prime the group name/community caches:', err));
        }

        if (connection === 'close') {
            if (shuttingDown) return; // sock.end() during shutdown() fires this same event — not a real drop

            const statusCode = lastDisconnect?.error?.output?.statusCode;
            if (statusCode === DisconnectReason.loggedOut) {
                console.error('Session logged out — delete the auth/ folder and restart to re-pair with a new QR code.', lastDisconnect?.error);

                // Hold the process open rather than letting it fall off the end
                // of the event loop. With no socket and no reconnect there is
                // nothing left to keep Node alive, so it exits, pm2 restarts it,
                // and it logs in again with the same dead credentials every few
                // seconds — 73 times over on 2026-08-20. Nothing here can mend a
                // logged-out session (it needs a person and the phone), so idle
                // instead of hammering WhatsApp's login endpoint, which is
                // exactly the traffic that gets an account flagged. Silently:
                // a dead session is obvious from the bot not answering !ping,
                // and it can't answer !log either, so repeating it in the log
                // would only bury the lines that explain what happened.
                setInterval(() => {}, 1 << 30); // deliberately not unref'd
            } else if (statusCode === DisconnectReason.connectionReplaced) {
                // 440: something else logged in with these same credentials and
                // took the session. Reconnecting straight away boots the other
                // client, which reconnects and boots this one, and the pair spin
                // against each other about once a second — which is what a stray
                // `node index.js` left running alongside the pm2 service did on
                // 2026-08-20. Back off hard and name the cause; whichever copy is
                // meant to survive can hold the session while the other waits.
                console.error(`Connection replaced — another client is using these credentials (check for a second bot process). Waiting ${CONFLICT_RETRY_MS}ms.`);
                setTimeout(() => connect().catch((err) => console.error('Failed to reconnect:', err)), CONFLICT_RETRY_MS);
            } else {
                // Backed off rather than immediate: a close that repeats (a
                // conflict, a network partition, WhatsApp refusing us) otherwise
                // becomes a hot reconnect loop that hammers the server and buries
                // the log under one line per second.
                const delayMs = Math.min(RECONNECT_BASE_MS * 2 ** reconnectAttempts, RECONNECT_MAX_MS);
                reconnectAttempts++;
                console.error(`Connection closed (status ${statusCode ?? 'unknown'}), reconnecting in ${delayMs}ms...`, lastDisconnect?.error);
                setTimeout(() => connect().catch((err) => console.error('Failed to reconnect:', err)), delayMs);
            }
        }
    });

    sock.ev.on('messages.upsert', ({ messages }) => {
        for (const msg of messages) {
            // Skip system/meta messages (revokes, ephemeral-setting changes,
            // etc.) that carry no real chat text
            if (!msg.message || msg.message.protocolMessage) continue;

            if (alreadyProcessed(msg.key.id)) continue;

            // Only act on something said recently — covers genuine deep
            // history-sync backlog after being offline a while, not just
            // Baileys' 'notify' vs other upsert types (see the note above
            // MAX_BACKLOG_AGE_MS for why type alone isn't the right gate)
            const ageMs = Date.now() - toNumber(msg.messageTimestamp) * 1000;
            if (ageMs > MAX_BACKLOG_AGE_MS) continue;

            // Recorded even for our own messages (fromMe) so !burnitall can
            // clean those up too — but our own messages never get dispatched
            // to commands/filters below, only recorded.
            if (isGroupJid(msg.key.remoteJid)) {
                recordMessage(msg);
            }
            if (msg.key.fromMe) continue;

            recordName(getAuthorId(msg), msg.pushName);
            // Cheap to do here and nowhere else to get it: some operations
            // (adding somebody, community removals) only work on the
            // phone-number jid — see lib/lidMapping.js
            recordLidMapping(getAuthorId(msg), getAuthorPn(msg));

            // Handled independently per message rather than awaited in
            // sequence, so a slow command (or one waiting on a rate-limited
            // API) can't stall the rest of a burst of incoming messages —
            // this is what used to bottleneck !shhh keeping up.
            // Bound to the chat for the whole dispatch (see lib/logger.js), so
            // every log line any command or filter writes while handling this
            // message records which chat it came from — that's what !log scopes on
            withChatContext(msg.key.remoteJid, () =>
                handleMessage(sock, botJid, msg).catch((err) => console.error('Unhandled error in message handler:', err)));
        }
    });

    return sock;
}

for (const reminder of reminders) {
    scheduleReminder(reminder);
}

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`Spam Moderation Bot is going offline (${signal})`);
    try {
        getSock()?.end(undefined);
    } catch (err) {
        console.error('Error during shutdown:', err);
    }
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

connect().catch((err) => console.error('Failed to connect:', err));
