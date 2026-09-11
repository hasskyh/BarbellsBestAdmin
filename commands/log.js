import fs from 'fs';
import { fromRoot } from '../lib/paths.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { isGroupJid, reply } from '../lib/wa.js';

const LOG_FILE = fromRoot('bot.log');
const LINES_PER_CHUNK = 25;
const LOG_REGEX = /^!log(g*)$/i;

// WhatsApp renders *_text_* as bold+italic — used to make a whole log line
// jump out of the wall of text when it's about a command: either a bare
// "!command" invocation logged verbatim by individual command handlers, or
// the generic "Command "name"" wrapper index.js logs around every handler call.
const COMMAND_LINE_REGEX = /!\w+|Command "\w+"/;

function highlightCommands(line) {
    return COMMAND_LINE_REGEX.test(line) ? `*_${line}_*` : line;
}

// The chat tag lib/logger.js stamps after the level on every line logged
// while handling a message: "[ts] [INFO] [<chat jid>] …". Capture group 1 is
// everything before it, group 2 the jid itself.
const CHAT_TAG_REGEX = /^(\[[^\]]*\] \[[A-Z]+\] )\[([^\]]*@[^\]]*)\] /;
const GROUP_JID_REGEX = /\d+@g\.us/g;

// Called in a group, the log is scoped to that group so a !log in one chat
// doesn't spill another chat's activity into it. A tagged line is decided by
// its tag alone — that's authoritative, whatever jids the message text
// happens to mention. Untagged lines are either chat-agnostic (startup,
// connection) or predate the tagging, so they fall back to the older rule:
// keep unless the text names some other group. In a DM there's no group to
// scope to and nothing is filtered.
function scopedToChat(line, chatJid) {
    const tagged = line.match(CHAT_TAG_REGEX);
    if (tagged) return tagged[2] === chatJid;

    const mentioned = line.match(GROUP_JID_REGEX);
    return !mentioned || mentioned.includes(chatJid);
}

// Redundant once every line shown is already this chat's, and it's 20-odd
// characters of jid per line in a WhatsApp message. Kept in an unscoped (DM)
// !log, where it's the only thing saying which chat a line came from.
function stripChatTag(line) {
    return line.replace(CHAT_TAG_REGEX, '$1');
}

export default {
    name: 'log',
    scope: 'any', // works in both group and private chats
    configKey: 'log',
    match(body) {
        return LOG_REGEX.test(body);
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        // Each extra g reaches one chunk further back rather than showing
        // more of the same window, so a chunk's contents stay stable across
        // calls instead of shifting with every new log line written between them
        const chunkCount = body.match(LOG_REGEX)[1].length + 1;

        let lines;
        try {
            lines = fs.readFileSync(LOG_FILE, 'utf-8').trim().split('\n');
        } catch (err) {
            await reply(sock, msg, 'No log file found.');
            return;
        }

        const scoped = isGroupJid(jid);
        if (scoped) {
            const total = lines.length;
            lines = lines.filter((line) => scopedToChat(line, jid)).map(stripChatTag);
            console.log(`!log: scoped ${total} lines down to ${lines.length}`);
        }

        // Oldest line first overall, so each chunk — and the sequence of
        // chunks itself — reads oldest-to-newest top to bottom, same order
        // the log file itself is written in.
        const tail = lines.slice(-chunkCount * LINES_PER_CHUNK);
        for (let i = 0; i < chunkCount; i++) {
            const chunk = tail.slice(i * LINES_PER_CHUNK, (i + 1) * LINES_PER_CHUNK);
            if (!chunk.length) continue;
            await reply(sock, msg, chunk.map(highlightCommands).join('\n'));
        }
    }
};
