import fs from 'fs';
import { fromRoot } from './paths.js';

// Persist every console.log/console.error call to disk as well as printing
// it, so crashes, incoming messages, and command activity are all still
// visible after the terminal's scrollback is gone.
const LOG_FILE = fromRoot('bot.log');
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

    originalConsoleError(...args);
    appendLog('ERROR', args);
};
