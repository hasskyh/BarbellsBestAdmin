import pino from 'pino';
import { fromRoot } from './paths.js';

// A couple of Baileys' own internal warnings are routine but log as a huge
// JSON blob with a full embedded stack trace — "failed to decrypt message"
// (one message lost to a Signal session hiccup, not actionable) and the
// "init queries" timeout (a non-critical post-connect properties fetch).
// Condense just those two down to one short line each via pino's logMethod
// hook; everything else logs normally.
const CONDENSED_MESSAGES = new Set(['failed to decrypt message', "unexpected error in 'init queries'"]);

// Diagnostics, off by default. Set both to capture everything Baileys says —
// every binary node in and out — to its own file:
//
//   WA_LOG_LEVEL=debug WA_LOG_FILE=bot-baileys.log pm2 restart barbelladmin --update-env
//
// That's the only way to see what the server actually sent around a failure:
// at the default 'warn' level, and with the two messages above condensed,
// everything that explains a stream error has already been thrown away by the
// time it reaches bot.log. Keep it off for normal running — 'debug' writes
// megabytes an hour and would bury bot.log if it shared it.
// A message that can't be decrypted never reaches the filters, so a spam
// post among them goes unmoderated — worth knowing about, but only as a
// rate-limited tally (at most one line per group per hour), not one line each.
const UNDECRYPTABLE_REPORT_INTERVAL_MS = 60 * 60 * 1000;
const undecryptable = new Map(); // group jid -> { pending, lastReportedAt }

function noteUndecryptable(jid) {
    const key = jid || 'unknown chat';
    const entry = undecryptable.get(key) ?? { pending: 0, lastReportedAt: 0 };
    entry.pending++;
    if (Date.now() - entry.lastReportedAt >= UNDECRYPTABLE_REPORT_INTERVAL_MS) {
        console.error(`Could not decrypt ${entry.pending} message(s) in ${key} — they were not moderated`);
        entry.pending = 0;
        entry.lastReportedAt = Date.now();
    }
    undecryptable.set(key, entry);
}

export function createBaileysLogger() {
    const level = process.env.WA_LOG_LEVEL || 'warn';
    const file = process.env.WA_LOG_FILE;

    if (file) {
        const dest = fromRoot(file);
        console.log(`Baileys diagnostics ON: level "${level}" -> ${dest} (unset WA_LOG_FILE to stop)`);
        return pino({ level }, pino.destination({ dest, sync: false, mkdir: true }));
    }

    return pino({
        level,
        hooks: {
            logMethod(args, method) {
                const [bindings, msg] = args;
                if (typeof msg === 'string' && CONDENSED_MESSAGES.has(msg) && bindings && typeof bindings === 'object') {
                    if (msg === 'failed to decrypt message') noteUndecryptable(bindings.key?.remoteJid);
                    return; // routine and not actionable — see above
                }
                return method.apply(this, args);
            }
        }
    });
}
