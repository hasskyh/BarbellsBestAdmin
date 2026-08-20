import fs from 'fs';
import { AsyncLocalStorage } from 'async_hooks';
import { fromRoot } from './paths.js';

// Persist every console.log/console.error call to disk as well as printing
// it, so crashes, incoming messages, and command activity are all still
// visible after the terminal's scrollback is gone.
const LOG_FILE = fromRoot('bot.log');

// Which chat the code writing a log line is currently handling. index.js
// binds this around each incoming message's dispatch, so every line a
// command, filter, or lib helper logs while handling that message is tagged
// with the chat's jid — without each of them having to accept and pass a jid
// along, and with no way to forget one. Lines logged outside any message
// (startup, connection changes) have no chat and stay untagged, which is
// what !log treats as "belongs to no group, always show".
const chatContext = new AsyncLocalStorage();

export function withChatContext(chatJid, fn) {
    return chatJid ? chatContext.run(chatJid, fn) : fn();
}

const originalConsoleLog = console.log.bind(console);
const originalConsoleError = console.error.bind(console);
const originalConsoleInfo = console.info.bind(console);

// Baileys (via @hapi/boom) throws connection/socket errors shaped like this
// rather than plain Errors — e.g. a reconnect-triggering close comes through
// as one of these. The stack trace points into ws/socket.js internals, not
// app code, so it's not actionable, and the object tacks on
// data/isBoom/isServer noise on top of it. Pull out just the HTTP-style
// status/error/message it's actually carrying.
function isBoomError(err) {
    return Boolean(err) && err.isBoom === true && err.output;
}

const BOOM_DATA_MAX_CHARS = 400;

function formatBoomError(err) {
    const { statusCode, payload } = err.output;
    const detail = payload?.error ? `${statusCode} ${payload.error}` : `status ${statusCode}`;
    const summary = payload?.message ? `${detail}: "${payload.message}"` : detail;

    // Baileys hangs the raw stream-error node off .data, and that's where the
    // *reason* lives — device_removed, bad_user_agent, a conflict's location.
    // Dropping it is why the 401 logout on 2026-08-20 can't be explained after
    // the fact: all that survived was "Session logged out". Truncated because a
    // node can carry a Buffer payload.
    if (err.data === null || err.data === undefined) return summary;

    let rendered;
    try {
        rendered = typeof err.data === 'string' ? err.data : JSON.stringify(err.data);
    } catch (stringifyErr) {
        rendered = String(err.data);
    }
    if (!rendered || rendered === '{}') return summary;
    if (rendered.length > BOOM_DATA_MAX_CHARS) rendered = `${rendered.slice(0, BOOM_DATA_MAX_CHARS)}…`;
    return `${summary} — ${rendered}`;
}

function formatLogArg(arg) {
    if (typeof arg === 'string') return arg;
    if (isBoomError(arg)) return formatBoomError(arg);
    if (arg instanceof Error) return arg.stack || arg.message;
    try {
        return JSON.stringify(arg);
    } catch (err) {
        return String(arg);
    }
}

function appendLog(level, args) {
    // Tagged in the file only — the terminal already shows one chat's worth of
    // context by being watched live, and the file is what !log reads back
    const chatJid = chatContext.getStore();
    const chatTag = chatJid ? `[${chatJid}] ` : '';
    const line = `[${new Date().toISOString()}] [${level}] ${chatTag}${args.map(formatLogArg).join(' ')}`;
    try {
        fs.appendFileSync(LOG_FILE, line + '\n');
    } catch (err) {
        originalConsoleError('Failed to write to log file:', err);
    }
}

// Side-effecting on import by design — every call site in the project should
// just use console.log/console.error and get the file tee for free.
console.log = (...args) => {
    originalConsoleLog(...args);
    appendLog('INFO', args);
};

// libsignal (a Baileys dependency) calls console.error directly — bypassing
// the pino logger passed into makeWASocket entirely — whenever a single
// message fails to decrypt. That's routine (session desync, a message
// arriving for a stale ratchet state, etc.) and not something app code can
// act on, but its raw form is a "Failed to decrypt..." line immediately
// followed by a second call carrying a full multi-line stack trace. Collapse
// both into one short line rather than dropping the signal entirely.
function condensedLibsignalNoise(args) {
    if (args.length === 1 && args[0] === 'Failed to decrypt message with any known session...') {
        return ''; // the very next console.error call carries the actual error — nothing to say yet
    }
    if (typeof args[0] === 'string' && args[0].startsWith('Session error:')) {
        return `Signal session error (that one message is lost, harmless): ${args[0].slice('Session error:'.length)}`;
    }
    return null;
}

console.error = (...args) => {
    const condensed = condensedLibsignalNoise(args);
    if (condensed !== null) {
        if (condensed) {
            originalConsoleError(condensed);
            appendLog('ERROR', [condensed]);
        }
        return;
    }

    // Swap any Boom error arg for its pretty one-liner before it ever
    // reaches the terminal — not just the file — so a reconnect (or any
    // other Baileys Boom error) doesn't dump its stack + isBoom/output
    // noise live while you're watching the process run.
    const prettyArgs = args.map((arg) => (isBoomError(arg) ? formatBoomError(arg) : arg));
    originalConsoleError(...prettyArgs);
    appendLog('ERROR', prettyArgs);
};

// libsignal also calls console.info directly (a different property from
// console.log, so patching console.log above doesn't catch it) to dump the
// full internal SessionEntry — chain keys, ratchet key pairs, the lot —
// every time it closes a superseded session during routine re-keying. Not
// an error, not actionable, and previously skipped bot.log's tee entirely
// since only console.log/console.error were patched.
console.info = (...args) => {
    if (args.length === 2 && args[0] === 'Closing session:') {
        const condensed = 'Signal session closed (routine key rotation, harmless)';
        originalConsoleInfo(condensed);
        appendLog('INFO', [condensed]);
        return;
    }

    originalConsoleInfo(...args);
    appendLog('INFO', args);
};
