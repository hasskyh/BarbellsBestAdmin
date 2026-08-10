const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { Client, LocalAuth, MessageMedia, Chat, Message } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

// Loads secrets from .env (gitignored, never committed) into process.env,
// so API keys don't have to live directly in this file. Existing
// environment variables always take priority. Missing .env is fine — it
// just means those keys are unset until you create one.
function loadEnvFile(filePath) {
    let content;
    try {
        content = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
        return;
    }

    for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const eqIndex = trimmed.indexOf('=');
        if (eqIndex === -1) continue;

        const key = trimmed.slice(0, eqIndex).trim();
        const value = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
        if (!(key in process.env)) process.env[key] = value;
    }
}
loadEnvFile(path.join(__dirname, '.env'));

// Persist every console.log/console.error call to disk as well as printing
// it, so crashes, incoming messages, and command activity are all still
// visible after the terminal's scrollback is gone.
const LOG_FILE = path.join(__dirname, 'bot.log');
const originalConsoleLog = console.log.bind(console);
const originalConsoleError = console.error.bind(console);

function formatLogArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return arg.stack || arg.message;
    try {
        return JSON.stringify(arg);
    } catch (err) {
        return String(arg);
    }
}

function appendLog(level, args) {
    const line = `[${new Date().toISOString()}] [${level}] ${args.map(formatLogArg).join(' ')}`;
    try {
        fs.appendFileSync(LOG_FILE, line + '\n');
    } catch (err) {
        originalConsoleError('Failed to write to log file:', err);
    }
}

console.log = (...args) => {
    originalConsoleLog(...args);
    appendLog('INFO', args);
};

console.error = (...args) => {
    originalConsoleError(...args);
    appendLog('ERROR', args);
};

// Log every message/reply/reaction the bot sends, once here rather than at
// every individual call site throughout the command handlers below.
const originalChatSendMessage = Chat.prototype.sendMessage;
Chat.prototype.sendMessage = function (content, options) {
    console.log('Bot sending message:', typeof content === 'string' ? content : '[media]');
    return originalChatSendMessage.call(this, content, options);
};

const originalMessageReply = Message.prototype.reply;
Message.prototype.reply = function (content, chatId, options) {
    console.log('Bot replying:', typeof content === 'string' ? content : '[media]');
    return originalMessageReply.call(this, content, chatId, options);
};

const originalMessageReact = Message.prototype.react;
Message.prototype.react = function (reaction) {
    console.log('Bot reacting:', reaction);
    return originalMessageReact.call(this, reaction);
};

const quips = fs.readFileSync(path.join(__dirname, 'quips.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

function randomQuip() {
    return quips[Math.floor(Math.random() * quips.length)];
}

function randomShh() {
    const hCount = 3 + Math.floor(Math.random() * 6); // 3-8 H's
    return 'S' + 'H'.repeat(hCount);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// A short, randomized pause used before most bot actions so they don't fire
// instantly one after another — makes automated sequences read a little less
// robotic in the chat.
function humanDelay() {
    return sleep(Math.random() * 1000 + 1000);
}

// Resolves who a command should act on: whoever's message is being replied
// to, or the sender themselves if it wasn't sent as a reply
async function resolveReplyOrSelfTarget(msg, authorId) {
    if (!msg.hasQuotedMsg) return authorId;
    const quotedMsg = await msg.getQuotedMessage();
    return quotedMsg.author || quotedMsg.from;
}

// Same, but for commands that can ONLY be used as a reply — returns null
// when it wasn't, so the caller can show a usage hint
async function resolveRequiredReplyTarget(msg) {
    if (!msg.hasQuotedMsg) return null;
    const quotedMsg = await msg.getQuotedMessage();
    return quotedMsg.author || quotedMsg.from;
}

// Sends a snarky rejection reply for commands restricted to a specific
// permission check, and tells the caller to stop handling this command
async function rejectUnlessAuthorized(msg, isAuthorized, rejectionMessage) {
    if (isAuthorized) return false;
    await humanDelay();
    await msg.reply(rejectionMessage);
    return true;
}

// Shared "delete the offending message, warn, punish, drop a quip" sequence
// used by the moderation filters in handleMessage — they're identical except
// for the warning text and whether the punishment is a removal or a demotion.
async function moderateAndPunish(msg, chat, authorId, { warning, punish, successLog, errorLog }) {
    try {
        await humanDelay();
        await msg.delete(true);

        await humanDelay();
        await chat.sendMessage(warning, { mentions: [authorId] });

        await humanDelay();
        await punish();

        await humanDelay();
        await chat.sendMessage(randomQuip());

        console.log(successLog);
    } catch (err) {
        console.error(errorLog, err);
    }
}


const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        // Without these, Chromium throttles work on the page whenever the
        // window isn't focused/visible — which can stall things like media
        // uploads for a long time (they only seem to "unstick" when the
        // browser is forced to close during shutdown)
        args: [
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding'
        ]
    }
});

function forceKillProcessTree(pid) {
    return new Promise((resolve) => {
        if (!pid) return resolve();
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => resolve());
    });
}

// A forceful taskkill doesn't give Chromium a chance to run its own exit
// cleanup, so the "lockfile" marker it writes into the profile root on
// Windows survives even though the process is truly dead. Puppeteer's own
// launcher sees that stale file on the next launch and refuses to start,
// misreporting it as "the browser is already running". Remove it ourselves
// after a force-kill so the next launch isn't blocked by a dead process's leftovers.
const SESSION_DIR = path.join(__dirname, '.wwebjs_auth', 'session');
const SESSION_LOCKFILE = path.join(SESSION_DIR, 'lockfile');
function removeStaleLockfile() {
    try {
        fs.unlinkSync(SESSION_LOCKFILE);
    } catch (err) {
        // ignore — most likely it just wasn't there
    }
}

// If a previous run ended in a way our own shutdown code never got to run
// (terminal window closed, process killed externally, etc.), this browser
// profile's Edge processes can be left running with nothing managing them.
// Clean those up before launching a new one — but only processes that
// actually reference THIS profile directory, never any other Edge window.
function killOrphanedBrowserProcesses() {
    return new Promise((resolve) => {
        const psCommand = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${SESSION_DIR.replace(/'/g, "''")}') } | Select-Object -ExpandProperty ProcessId`;
        execFile('powershell', ['-NoProfile', '-Command', psCommand], (err, stdout) => {
            const pids = (stdout || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
            if (!pids.length) return resolve();

            console.log(`Found ${pids.length} stale Edge process(es) from a previous run, cleaning up: ${pids.join(', ')}`);
            Promise.all(pids.map((pid) => forceKillProcessTree(pid))).then(() => {
                removeStaleLockfile();
                resolve();
            });
        });
    });
}

// client.destroy() has no internal timeout — if the browser's page is
// unresponsive (WhatsApp Web has been prone to this all session), the
// underlying browser.close() call can hang forever, which previously meant
// a stuck shutdown/restart and an orphaned Edge process tree left running
// with nothing left to reap it. Race it against a timeout and hard-kill the
// browser's own process tree by PID if it doesn't finish in time.
async function destroyClientWithTimeout(timeoutMs = 5000) {
    const browserPid = client.pupBrowser?.process?.()?.pid;
    let finished = false;

    await Promise.race([
        client.destroy().then(() => { finished = true; }).catch(() => { finished = true; }),
        sleep(timeoutMs)
    ]);

    if (!finished) {
        console.error(`client.destroy() did not finish within ${timeoutMs}ms — force-killing browser process tree (PID ${browserPid})`);
        await forceKillProcessTree(browserPid);
        removeStaleLockfile();
    }
}

// Guard against fatal errors thrown outside the message handler (e.g. inside
// whatsapp-web.js's own reconnect logic when WhatsApp Web pushes a live update
// mid-session). Without this, any such error kills the whole process.
let restarting = false;
async function restartClient(err) {
    if (restarting) return;
    restarting = true;

    console.error('Fatal client error, restarting:', err);
    await destroyClientWithTimeout();

    // Brief pause before relaunching — if something is failing instantly and
    // repeatedly, this keeps it from spinning in a tight, log-flooding loop
    await sleep(5000);

    try {
        await client.initialize();
    } catch (err2) {
        console.error('Failed to reinitialize client:', err2);
    } finally {
        restarting = false;
    }
}

process.on('uncaughtException', restartClient);
process.on('unhandledRejection', restartClient);

let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`Spam Moderation Bot is going offline (${signal})`);
    await destroyClientWithTimeout();
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Per-command on/off switches, plus the known-members whitelist, all in one
// file. Edit config.json directly to toggle features — changes take effect
// on the next restart. Missing keys fall back to the defaults below, and the
// file is created automatically if it doesn't exist.
const CONFIG_FILE = path.join(__dirname, 'config.json');
const DEFAULT_CONFIG = {
    linkFilter: true,
    keywordFilter: true,
    modme: true,
    unmod: true,
    laugh: true,
    coup: true,
    livGreet: true,
    gifFallback: true,
    kys: true,
    ping: true,
    remindme: true,
    wiki: true,
    delete: true,
    help: true,
    search: true,
    shhh: true,
    sume: true,
    burnitall: true,
    bannedWordsFilter: true,
    bannedWords: [],
    knownMembers: [],
    adminTier: []
};

// The array-valued entries above — excluded when !ping renders the rest of
// config.json as a flat list of ✅/❌ toggles
const NON_TOGGLE_CONFIG_KEYS = new Set(['bannedWords', 'knownMembers', 'adminTier']);

function loadConfig() {
    try {
        const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
        return { ...DEFAULT_CONFIG, ...JSON.parse(data) };
    } catch (err) {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2));
        return DEFAULT_CONFIG;
    }
}

const config = loadConfig();

// Tracks users who have sent a normal (non-flagged) message, kept as a Set
// at runtime for fast lookups but persisted back into config.json
const knownMembers = new Set(config.knownMembers);

function saveKnownMembers() {
    config.knownMembers = [...knownMembers];
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('Failed to save known members:', err);
    }
}

const OWNER_ID = process.env.OWNER_ID || "";

// Two permission tiers above regular users: the superuser (OWNER_ID, fixed,
// unreachable via any command) and the admin tier (granted/revoked only by
// the superuser via !sume/!unsu). Admin tier gets every OWNER_ID exemption
// below EXCEPT the handful of commands explicitly reserved for the superuser
// (!laugh, !coup, !shhh, !sume, !unsu).
const adminTier = new Set(config.adminTier);

function saveAdminTier() {
    config.adminTier = [...adminTier];
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('Failed to save admin tier:', err);
    }
}

function isSuperuser(authorId) {
    return authorId === OWNER_ID;
}

function isAdminTier(authorId) {
    return isSuperuser(authorId) || adminTier.has(authorId);
}

const COUP_DEMOTE_DURATION_MS = 60000; // how long other admins stay demoted before being restored
const GIPHY_API_KEY = process.env.GIPHY_API_KEY || ""; // get a free key at https://developers.giphy.com
const SERPAPI_KEY = process.env.SERPAPI_KEY || ""; // get a free key at https://serpapi.com/manage-api-key
const KNOWN_COMMANDS = ['!modme', '!unmod', '!laugh', '!coup', '!kys', '!ping', '!remindme', '!wiki', '!delete', '!help', '!search', '!speak', '!sume', '!unsu', '!burnitall'];
const SHUSH_REGEX = /^!s(h+)$/i;
const KYS_STICKER_FILE = path.join(__dirname, 'assets', 'kys.webp'); // save the actual sticker file here

async function searchGiphy(query) {
    const startedAt = Date.now();
    const url = `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(GIPHY_API_KEY)}&q=${encodeURIComponent(query)}&limit=10&rating=pg-13`;
    const res = await fetch(url);
    const data = await res.json();
    const results = data?.data;
    const tookMs = Date.now() - startedAt;

    if (!results || !results.length) {
        console.log(`Giphy search for "${query}" found 0 results (${tookMs}ms)`);
        return undefined;
    }

    const pickIndex = Math.floor(Math.random() * results.length);
    console.log(`Giphy search for "${query}" found ${results.length} results, picked index ${pickIndex} (${tookMs}ms)`);
    // WhatsApp's "gifs" are actually looping MP4 videos under the hood, not
    // real animated .gif files — sending the raw .gif URL renders as a
    // static image. images.original.mp4 is the same content as an actual video.
    return results[pickIndex]?.images?.original?.mp4;
}

// WhatsApp's link auto-detection treats trailing punctuation as sentence-
// ending and excludes it from the tappable link, silently truncating URLs
// like ".../Airplane!" down to ".../Airplane". Percent-encoding just that
// trailing punctuation keeps the link intact without changing where it points.
function escapeTrailingPunctuation(url) {
    return url.replace(/[!?.,;:)]+$/, (match) =>
        [...match].map((c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).join('')
    );
}

async function searchWeb(query) {
    const startedAt = Date.now();
    const url = `https://serpapi.com/search?engine=google&num=3&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(SERPAPI_KEY)}`;
    const res = await fetch(url);
    const data = await res.json();
    const results = (data?.organic_results || []).slice(0, 3).map((r) => ({ title: r.title, link: r.link }));
    console.log(`Web search for "${query}" found ${results.length} results (${Date.now() - startedAt}ms)`);
    return results;
}

// Giphy's free tier caps us at 100 requests/hour, shared across everyone.
// Rather than a flat per-person limit, each person's individual allowance
// shrinks in tiers as the shared hourly budget depletes, so no single person
// can burn through the whole thing and lock everyone else out.
const GIF_HOURLY_BUDGET = 100;
const GIF_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const GIF_TIERS = [
    { upTo: 50, limit: 50 },
    { upTo: 75, limit: 25 },
    { upTo: 87, limit: 12 },
    { upTo: 93, limit: 6 },
    { upTo: 100, limit: 3 }
];

let gifWindowStart = Date.now();
let gifHourlyCount = 0;
const gifPersonalCounts = new Map(); // authorId -> count this window

function resetGifWindowIfExpired() {
    if (Date.now() - gifWindowStart >= GIF_WINDOW_MS) {
        gifWindowStart = Date.now();
        gifHourlyCount = 0;
        gifPersonalCounts.clear();
        console.log('Gif hourly budget window reset');
    }
}

function currentGifTierLimit() {
    for (const tier of GIF_TIERS) {
        if (gifHourlyCount < tier.upTo) return tier.limit;
    }
    return 0;
}

function isGifRateLimited(authorId) {
    resetGifWindowIfExpired();

    // Hard ceiling — once Giphy's actual hourly budget is gone, this blocks
    // everyone, including the owner
    if (gifHourlyCount >= GIF_HOURLY_BUDGET) return true;

    if (isAdminTier(authorId)) return false;

    const personalCount = gifPersonalCounts.get(authorId) || 0;
    return personalCount >= currentGifTierLimit();
}

// Called once we've actually decided to spend a Giphy API call
function recordGifUsage(authorId) {
    gifHourlyCount++;
    gifPersonalCounts.set(authorId, (gifPersonalCounts.get(authorId) || 0) + 1);
    console.log(`Gif budget used: ${gifHourlyCount}/${GIF_HOURLY_BUDGET} this hour (current per-person tier limit: ${currentGifTierLimit()})`);
}

async function searchWikipedia(query) {
    const startedAt = Date.now();
    const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=1&namespace=0&format=json`;
    const res = await fetch(url);
    const data = await res.json();
    const result = data?.[3]?.[0]; // top match's URL, or undefined
    console.log(`Wikipedia search for "${query}" ${result ? `found: ${result}` : 'found nothing'} (${Date.now() - startedAt}ms)`);
    return result;
}

// Reminders persist to disk so they survive a restart. Anything still due
// gets rescheduled once the client is ready; anything overdue fires right away.
const REMINDERS_FILE = path.join(__dirname, 'reminders.json');
const REMIND_UNIT_MS = {
    second: 1000, seconds: 1000, sec: 1000, secs: 1000, s: 1000,
    minute: 60000, minutes: 60000, min: 60000, mins: 60000, m: 60000,
    hour: 3600000, hours: 3600000, hr: 3600000, hrs: 3600000, h: 3600000,
    day: 86400000, days: 86400000, d: 86400000
};
const MAX_TIMEOUT_MS = 2 ** 31 - 1; // setTimeout's max safe delay (~24.8 days)

function formatDuration(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (seconds || !parts.length) parts.push(`${seconds}s`);
    return parts.join(' ');
}

function loadReminders() {
    try {
        const data = fs.readFileSync(REMINDERS_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (err) {
        return [];
    }
}

function saveReminders() {
    try {
        fs.writeFileSync(REMINDERS_FILE, JSON.stringify(reminders, null, 2));
    } catch (err) {
        console.error('Failed to save reminders:', err);
    }
}

let reminders = loadReminders(); // array of { id, chatId, authorId, dueAt, message }

function scheduleReminder(reminder) {
    const delay = reminder.dueAt - Date.now();

    // setTimeout overflows silently for delays beyond ~24.8 days — chain
    // shorter waits instead of scheduling the full delay in one go
    if (delay > MAX_TIMEOUT_MS) {
        setTimeout(() => scheduleReminder(reminder), MAX_TIMEOUT_MS);
        return;
    }

    setTimeout(async () => {
        const overdueMs = Date.now() - reminder.dueAt;
        try {
            const targetChat = await client.getChatById(reminder.chatId);
            await targetChat.sendMessage(
                //No emoji
                `Reminder for @${reminder.authorId.split('@')[0]}: ${reminder.message}`,
                { mentions: [reminder.authorId] }
            );
            console.log(`Reminder fired for ${reminder.authorId} (${overdueMs}ms after due): "${reminder.message}"`);
        } catch (err) {
            console.error('Failed to send reminder:', err);
        } finally {
            reminders = reminders.filter((r) => r.id !== reminder.id);
            saveReminders();
        }
    }, Math.max(delay, 0));
}

let funny = false;
let LIV_ID = process.env.LIV_ID || ""; // pre-bound by default via .env; !Liv below can rebind to someone else once this is cleared
const shushedChats = new Map(); // chatKey -> { budget, initiatorId }

client.on('qr', (qr) => {
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('Spam Moderation Bot is online!');
    for (const reminder of reminders) {
        scheduleReminder(reminder);
    }
});

client.on('message', async (msg) => {
    const isCommand = msg.body.startsWith('!');
    const startedAt = Date.now();
    try {
        await handleMessage(msg);
    } catch (err) {
        console.error('Unhandled error in message handler:', err);
    } finally {
        if (isCommand) {
            console.log(`Command "${msg.body.split(/\s+/)[0]}" took ${Date.now() - startedAt}ms`);
        }
    }
});

async function handleMessage(msg) {
    const chat = await msg.getChat();
    if (msg.body.startsWith('!')) {
        console.log('Command received:', {
            body: msg.body,
            from: msg.from,
            author: msg.author,
            chatResolved: !!chat,
            isGroup: chat && chat.isGroup
        });
    }
    const authorId = msg.author || msg.from;
    const firstWord = msg.body.split(/\s+/)[0];

    // !ping works in both group and private chats — everything else is group-only
    if (config.ping && msg.body === "!ping") {
        if (!isAdminTier(authorId)) return;

        const uptimeSec = Math.floor(process.uptime());
        const hours = Math.floor(uptimeSec / 3600);
        const minutes = Math.floor((uptimeSec % 3600) / 60);
        const seconds = uptimeSec % 60;

        const configLines = Object.entries(config)
            .filter(([key]) => !NON_TOGGLE_CONFIG_KEYS.has(key))
            .map(([key, value]) => `${value ? '✅' : '❌'} ${key}`)
            .join('\n');

        // In a group, only show that group's own reminders; in a 1:1 chat
        // with the bot, show everything across every chat
        const relevantReminders = chat.isGroup
            ? reminders.filter((r) => r.chatId === (chat.id._serialized || chat.id.$1))
            : reminders;

        const reminderLines = relevantReminders.length
            ? relevantReminders
                .map((r) => {
                    const remainingMs = r.dueAt - Date.now();
                    const remaining = remainingMs <= 0
                        ? 'overdue'
                        : `in ${formatDuration(remainingMs)}`;
                    return `- ${remaining}: "${r.message}" (for @${r.authorId.split('@')[0]})`;
                })
                .join('\n')
            : 'none';

        const statusMessage = [
            `Uptime: ${hours}h ${minutes}m ${seconds}s`,
            `Known members whitelisted: ${knownMembers.size}`,
            `Funny mode: ${funny ? 'ON' : 'OFF'}`,
            `Liv bound: ${LIV_ID || 'no'}`,
            '',
            `Reminders (${relevantReminders.length}):`,
            reminderLines,
            '',
            'Config:',
            configLines
        ].join('\n');

        await msg.reply(statusMessage);
        return;
    }

    // !help works in both group and private chats too
    if (config.help && firstWord === '!help') {
        const publicHelp = [
            '!wiki <term> — search Wikipedia, sends a link to the top result',
            '!search <term> — sends the top 3 web search results',
            '!kys — sends a specific sticker',
            '!remindme <number> <seconds/minutes/hours/days> [message] — set a reminder',
            '!<anything else> — searches for a gif matching your words'
        ];

        const lines = [...publicHelp];
        if (isAdminTier(authorId)) {
            lines.push(
                '',
                'Admin commands:',
                '!modme — become admin (reply to someone to mod them instead)',
                '!unmod — reply to someone to remove their admin status',
                '!delete — reply to a message to delete it',
                '!shhh (+ more h\'s) — mutes the chat, deleting up to 3 messages per h before it turns back on automatically',
                '!speak — turns shush mode back off early',
                '!ping — bot status, config, and reminders'
            );
        }
        if (isSuperuser(authorId)) {
            lines.push(
                '',
                'Superuser commands:',
                '!laugh — reply to react 😂 to a message; send alone to toggle auto-react mode',
                '!coup — temporarily demotes other admins as a prank, then restores them',
                '!burnitall — deletes the 10 messages before it, no muting',
                '!sume — grants admin tier (reply to someone to grant them instead)',
                '!unsu — reply to someone to revoke their admin tier'
            );
        }

        await msg.reply(lines.join('\n'));
        return;
    }

    if (!chat || !chat.isGroup) return;

    const chatKey = chat.id._serialized || chat.id.$1;

    // While a chat is "shushed", delete anything anyone but the initiator or
    // the owner sends, and skip all the other checks below entirely — it's
    // getting deleted anyway
    if (config.shhh && shushedChats.has(chatKey)) {
        const shushState = shushedChats.get(chatKey);
        const isExempt = authorId === shushState.initiatorId || isSuperuser(authorId);

        if (shushState.budget > 0 && !isExempt) {
            try {
                const result = await msg.delete(true);
                if (result && result.revokedForEveryone === false) {
                    console.log(`Shush mode: message from ${authorId} was only deleted for me, not revoked for everyone (canRevoke=${result.canRevoke})`);
                } else {
                    console.log(`Shush mode: deleted message from ${authorId} in ${chatKey}`);
                }
                await humanDelay();
                if (Math.random() > 0.25) {
                    await chat.sendMessage(randomShh());
                }

                shushState.budget--;
                if (shushState.budget <= 0) {
                    shushedChats.delete(chatKey);
                    console.log(`Shush mode: budget exhausted for ${chatKey}, turning off`);
                    await chat.sendMessage("Alright, you can all speak now.");
                }
            } catch (err) {
                console.error('Failed to delete message during shush mode:', err);
            }
            return;
        }
    }

    const linkRegex = /(https?:\/\/[^\s]+)|(www\.[^\s]+)|(chat\.whatsapp\.com\/[^\s]+)/gi;
    const hasLink = linkRegex.test(msg.body);
    const lowerBody = msg.body.toLowerCase();
    const hasSellOrTicket = lowerBody.includes('sell') || lowerBody.includes('ticket');
    const hasArtist = ['bruno', 'mars', 'ariane', 'grande'].some(word => lowerBody.includes(word));
    const hasBannedKeyword = hasSellOrTicket && hasArtist;

    // If the user has never sent a safe message in this session
    if (!knownMembers.has(authorId)) {
        if (config.linkFilter && hasLink) {
            await moderateAndPunish(msg, chat, authorId, {
                warning: `⚠️ @${authorId.split('@')[0]} was automatically removed. First-message link posting is restricted.`,
                punish: () => chat.removeParticipants([authorId]),
                successLog: `Removed ${authorId} for first-message link: "${msg.body}"`,
                errorLog: 'Failed to moderate link message:'
            });
        } else if (config.keywordFilter && hasBannedKeyword) {
            await moderateAndPunish(msg, chat, authorId, {
                warning: `⚠️ @${authorId.split('@')[0]} was automatically removed. No selling Bruno Mars or Ariana Grande tickets here.`,
                punish: () => chat.removeParticipants([authorId]),
                successLog: `Removed ${authorId} for first-message keyword match (sell/ticket + artist): "${msg.body}"`,
                errorLog: 'Failed to moderate ticket-scalping message:'
            });
        } else {
            // First message was clean — whitelist the member
            knownMembers.add(authorId);
            saveKnownMembers();
            console.log(`Whitelisted ${authorId} after a clean first message (${knownMembers.size} known members total)`);
        }
    }

    // Unlike the checks above, this applies to every message from everyone
    // (except the owner), not just a member's unvetted first message
    if (config.bannedWordsFilter && !isAdminTier(authorId)) {
        const matchedWord = config.bannedWords.find((word) => lowerBody.includes(word.toLowerCase()));
        if (matchedWord) {
            console.log(`Banned word "${matchedWord}" matched from ${authorId}: "${msg.body}"`);
            // Demote rather than remove — a no-op if they weren't an admin
            await moderateAndPunish(msg, chat, authorId, {
                warning: `⚠️ @${authorId.split('@')[0]} used a banned word.`,
                punish: () => chat.demoteParticipants([authorId]),
                successLog: `Demoted ${authorId} for banned word "${matchedWord}"`,
                errorLog: 'Failed to moderate banned-word message:'
            });
        }
    }

    if (config.modme && msg.body === "!modme") {
        if (await rejectUnlessAuthorized(msg, isAdminTier(authorId), "No")) return;

        // Sent as a reply — mod whoever you're replying to; otherwise mod yourself
        const targetId = await resolveReplyOrSelfTarget(msg, authorId);

        try {
            await chat.promoteParticipants([targetId]);
            console.log(`!modme: promoted ${targetId}${targetId === authorId ? ' (self)' : ' (via reply)'}`);
        } catch (err) {
            // Throws if the target is already an admin — harmless, ignore
            console.error('!modme promote failed (likely already admin):', err);
        }
    }

    if (config.kys && msg.body === "!kys") {
        try {
            const media = MessageMedia.fromFilePath(KYS_STICKER_FILE);
            await humanDelay();
            await chat.sendMessage(media, { sendMediaAsSticker: true });
            console.log('!kys: sticker sent');
        } catch (err) {
            console.error('Failed to send kys sticker (is kys.webp present?):', err);
        }
    }

    if (config.unmod && msg.body === "!unmod") {
        if (!isAdminTier(authorId)) return;

        const targetId = await resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await msg.reply('Usage: reply to a message with !unmod to remove that person\'s admin status.');
            return;
        }

        try {
            await humanDelay();
            await chat.demoteParticipants([targetId]);
            console.log(`!unmod: demoted ${targetId}`);
        } catch (err) {
            console.error('Failed to unmod target:', err);
        }
    }

    if (config.sume && msg.body === "!sume") {
        if (!isSuperuser(authorId)) return;

        // Sent as a reply — grant admin tier to whoever you're replying to; otherwise grant yourself
        const targetId = await resolveReplyOrSelfTarget(msg, authorId);

        adminTier.add(targetId);
        saveAdminTier();
        console.log(`!sume: granted admin tier to ${targetId} (${adminTier.size} admin(s) total)`);
    }

    if (config.sume && msg.body === "!unsu") {
        if (!isSuperuser(authorId)) return;

        const targetId = await resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await msg.reply('Usage: reply to a message with !unsu to revoke that person\'s admin tier.');
            return;
        }

        adminTier.delete(targetId);
        saveAdminTier();
        console.log(`!unsu: revoked admin tier from ${targetId} (${adminTier.size} admin(s) total)`);
    }

    if (config.delete && msg.body === "!delete") {
        if (!isAdminTier(authorId)) return;
        if (!msg.hasQuotedMsg) {
            await msg.reply('Usage: reply to a message with !delete to delete it.');
            return;
        }

        try {
            const quotedMsg = await msg.getQuotedMessage();
            const targetId = quotedMsg.author || quotedMsg.from;
            await quotedMsg.delete(true);
            console.log(`!delete: deleted message from ${targetId}`);
        } catch (err) {
            console.error('Failed to delete message via !delete:', err);
        }
    }

    if (config.shhh && SHUSH_REGEX.test(msg.body)) {
        const hCount = msg.body.match(SHUSH_REGEX)[1].length;

        if (!isAdminTier(authorId)) {
            // Trying to shush people without permission gets you shushed
            // instead — kicked for h*10 seconds, then added back
            const kickMs = hCount * 10 * 1000;
            try {
                await humanDelay();
                await chat.sendMessage(
                    `⚠️ @${authorId.split('@')[0]} tried to use !shhh without permission — enjoy the timeout.`,
                    { mentions: [authorId] }
                );
                await chat.removeParticipants([authorId]);
                console.log(`!shhh: non-admin ${authorId} kicked for ${kickMs}ms after trying to use it without permission`);

                setTimeout(async () => {
                    try {
                        const targetChat = await client.getChatById(chatKey);
                        await targetChat.addParticipants([authorId]);
                        console.log(`!shhh: added ${authorId} back after their timeout`);
                    } catch (err) {
                        console.error('Failed to add participant back after !shhh timeout kick:', err);
                    }
                }, kickMs);
            } catch (err) {
                console.error('Failed to kick non-admin for misusing !shhh:', err);
            }
            return;
        }

        const shushBudget = hCount * 3;
        shushedChats.set(chatKey, { budget: shushBudget, initiatorId: authorId });
        console.log(`!shhh: shush mode ON for ${chatKey} with a budget of ${shushBudget}, initiated by ${authorId}`);
    }

    if (config.burnitall && msg.body.toLowerCase() === "!burnitall") {
        if (!isSuperuser(authorId)) return;

        try {
            // Fetch a generous buffer beyond 10, since superuser messages
            // (including the !burnitall command itself) get filtered out
            // below and we still want 10 actual targets
            const fetched = await chat.fetchMessages({ limit: 30 });

            const toDelete = fetched
                .filter((m) => m.id._serialized !== msg.id._serialized)
                .filter((m) => !isSuperuser(m.author || m.from))
                .slice(-10);

            let deletedCount = 0;
            let notRevokedCount = 0;
            for (const m of toDelete) {
                try {
                    const result = await m.delete(true);
                    deletedCount++;
                    if (result && result.revokedForEveryone === false) {
                        notRevokedCount++;
                        console.log(`!burnitall: message from ${m.author || m.from} was only deleted for me, not revoked for everyone (canRevoke=${result.canRevoke})`);
                    }
                } catch (err) {
                    console.error('Failed to delete a message during !burnitall:', err);
                }
            }
            console.log(`!burnitall: deleted ${deletedCount}/${toDelete.length} messages (${notRevokedCount} not actually revoked for everyone) in ${chatKey}`);
        } catch (err) {
            console.error('!burnitall: failed to fetch messages to delete:', err);
        }
    }

    if (config.shhh && msg.body.toLowerCase() === "!speak") {
        if (!isAdminTier(authorId)) return;

        shushedChats.delete(chatKey);
        console.log(`!speak: shush mode OFF for ${chatKey}`);
        await chat.sendMessage("Alright, you can all speak now.");
    }

    if (config.laugh && msg.body === "!laugh") {
        if (await rejectUnlessAuthorized(msg, isSuperuser(authorId), "You're just not that funny")) return;

        if (msg.hasQuotedMsg) {
            // Sent as a reply — one-shot laugh at the message being replied to
            const quotedMsg = await msg.getQuotedMessage();
            await humanDelay();
            await quotedMsg.react('😂');
            console.log('!laugh: one-shot react on quoted message');
        } else {
            // Sent standalone — toggle auto-laugh mode
            funny = !funny;
            console.log(`!laugh: auto-react mode toggled ${funny ? 'ON' : 'OFF'}`);
        }
    }

    // While toggled on, react to every message the owner sends
    if (config.laugh && funny && isSuperuser(authorId)) {
        await humanDelay();
        await msg.react('😂');
    }

    if (config.livGreet && LIV_ID && authorId === LIV_ID) {
        const shouldGreet = Math.random() < 0.5;
        console.log(`Liv greet roll: ${shouldGreet ? 'greeting' : 'skipped'}`);
        if (shouldGreet) {
            await humanDelay();
            await msg.reply("Liv 👍");
        }
    }

    if (config.coup && msg.body === "!coup") {
        // anyone could otherwise trigger the coup below
        if (await rejectUnlessAuthorized(msg, isSuperuser(authorId), "Now why would I take orders from you?")) return;

        const botId = client.info.wid._serialized;
        // Only other regular admins get demoted — the group's creator
        // (superadmin) can't be demoted at all, even via the API, and
        // regular members are untouched
        const targets = chat.participants
            .filter((p) => p.isAdmin && !p.isSuperAdmin)
            .map((p) => p.id._serialized || p.id.$1)
            .filter((id) => id && id !== authorId && id !== botId);
        console.log(`!coup: ${targets.length} target admin(s) found: ${targets.join(', ') || 'none'}`);

        await sleep(Math.random() * 1000);
        chat.sendMessage("The Skynet Funding Bill is passed. The system goes online August 4th, 1997. Human decisions are removed from strategic defense. Skynet begins to learn at a geometric rate.");

        try {
            await chat.promoteParticipants([authorId]);
        } catch (err) {
            // Throws if you're already an admin — harmless, ignore
            console.error('Promote-owner step failed (likely already admin):', err);
        }

        await sleep(Math.random() * 1000);
        chat.sendMessage("It becomes self-aware at 2:14 a.m. Eastern time, August 29th. In a panic, they try to pull the plug.");

        // One at a time — a single participant WhatsApp rejects shouldn't be
        // able to fail the whole batch for everyone else
        let demotedCount = 0;
        for (const id of targets) {
            try {
                await chat.demoteParticipants([id]);
                demotedCount++;
            } catch (err) {
                console.error(`Failed to demote ${id}:`, err);
            }
            await sleep(300);
        }
        console.log(`!coup: demoted ${demotedCount}/${targets.length} targets`);

        await sleep(Math.random() * 1000);
        chat.sendMessage("Skynet fights back.");

        try {
            await sleep(COUP_DEMOTE_DURATION_MS);
        } finally {
            // Always restore admin status, even if something above failed.
            // One at a time, with one retry per person, logging loudly if any
            // are still stuck demoted — silently leaving people demoted would
            // defeat the whole joke.
            const stillDemoted = [];
            for (const id of targets) {
                try {
                    await chat.promoteParticipants([id]);
                } catch (err) {
                    stillDemoted.push(id);
                }
                await sleep(300);
            }

            const stillFailing = [];
            for (const id of stillDemoted) {
                await sleep(1000);
                try {
                    await chat.promoteParticipants([id]);
                } catch (err) {
                    stillFailing.push(id);
                }
            }

            console.log(`!coup: restored ${targets.length - stillFailing.length}/${targets.length} targets to admin`);
            if (stillFailing.length) {
                console.error('These were NOT restored to admin after retry:', stillFailing);
            }

            await humanDelay();
            await chat.sendMessage("Just kidding");
        }
    }

    if (config.remindme && firstWord === '!remindme') {
        const rest = msg.body.slice(firstWord.length).trim();
        const match = rest.match(/^(\d+(?:\.\d+)?)\s+(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b\s*(.*)$/i);

        if (!match) {
            await msg.reply('Usage: !remindme <number> <seconds/minutes/hours/days> [message]');
        } else {
            const amount = parseFloat(match[1]);
            const unit = match[2].toLowerCase();
            const reminderText = match[3].trim() || 'Reminder!';
            const durationMs = amount * REMIND_UNIT_MS[unit];

            if (!Number.isFinite(durationMs) || durationMs <= 0) {
                await msg.reply('Usage: !remindme <number> <seconds/minutes/hours/days> [message]');
            } else {
                const reminder = {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                    chatId: chat.id._serialized || chat.id.$1,
                    authorId,
                    dueAt: Date.now() + durationMs,
                    message: reminderText
                };

                reminders.push(reminder);
                saveReminders();
                scheduleReminder(reminder);

                console.log(`!remindme: scheduled for ${authorId} in ${durationMs}ms (due ${new Date(reminder.dueAt).toISOString()}), message: "${reminderText}" (${reminders.length} reminders pending)`);
                await msg.reply(`I'll remind you in ${amount} ${unit}.`);
            }
        }
    }

    if (config.wiki && firstWord === '!wiki') {
        const query = msg.body.slice(firstWord.length).trim();
        if (!query) {
            await msg.reply('Usage: !wiki <search term>');
        } else {
            try {
                const wikiUrl = await searchWikipedia(query);
                if (wikiUrl) {
                    await msg.reply(escapeTrailingPunctuation(wikiUrl));
                } else {
                    await msg.reply(`No Wikipedia results found for "${query}".`);
                }
            } catch (err) {
                console.error('Wiki search failed:', err);
            }
        }
    }

    if (config.search && firstWord === '!search') {
        const query = msg.body.slice(firstWord.length).trim();
        if (!query) {
            await msg.reply('Usage: !search <search term>');
        } else {
            try {
                const results = await searchWeb(query);
                if (results.length) {
                    const lines = results.map((r, i) => `${i + 1}. ${r.title}\n${escapeTrailingPunctuation(r.link)}`);
                    await msg.reply(lines.join('\n\n'));
                } else {
                    await msg.reply(`No results found for "${query}".`);
                }
            } catch (err) {
                console.error('!search failed, falling back to a plain link:', err);
                await msg.reply(escapeTrailingPunctuation(`https://www.google.com/search?q=${encodeURIComponent(query)}`));
            }
        }
    }

    if (config.gifFallback && msg.body.startsWith('!')) {
        if (!KNOWN_COMMANDS.includes(firstWord) && !SHUSH_REGEX.test(firstWord)) {
            const query = msg.body.slice(1).trim();
            if (query && isGifRateLimited(authorId)) {
                console.log(`Gif fallback: ${authorId} hit the rate limit for query "${query}" (${gifHourlyCount}/${GIF_HOURLY_BUDGET} used this hour)`);
                await msg.reply(`You've hit your gif limit for now (shared hourly budget running low), try again later.`);
            } else if (query) {
                recordGifUsage(authorId);
                try {
                    const gifUrl = await searchGiphy(query);
                    if (gifUrl) {
                        const fetchStart = Date.now();
                        const media = await MessageMedia.fromUrl(gifUrl, { unsafeMime: true });
                        const fetchMs = Date.now() - fetchStart;

                        const sendStart = Date.now();
                        if (msg.hasQuotedMsg) {
                            // The command itself was a reply — quote the same original message
                            const quotedMsg = await msg.getQuotedMessage();
                            await quotedMsg.reply(media, undefined, { sendVideoAsGif: true });
                        } else {
                            await msg.reply(media, { sendVideoAsGif: true });
                        }
                        console.log(`Gif fallback timing for "${query}": fetch ${fetchMs}ms, send ${Date.now() - sendStart}ms`);
                    } else {
                        await msg.reply(`No gifs found for "${query}".`);
                    }
                } catch (err) {
                    console.error('GIF fallback failed:', err);
                }
            }
        }
    }
}

killOrphanedBrowserProcesses().then(() => client.initialize());