import pino from 'pino';

// A couple of Baileys' own internal warnings are routine but log as a huge
// JSON blob with a full embedded stack trace — "failed to decrypt message"
// (one message lost to a Signal session hiccup, not actionable) and the
// "init queries" timeout (a non-critical post-connect properties fetch).
// Condense just those two down to one short line each via pino's logMethod
// hook; everything else logs normally.
const CONDENSED_MESSAGES = new Set(['failed to decrypt message', "unexpected error in 'init queries'"]);

export function createBaileysLogger() {
    return pino({
        level: 'warn',
        hooks: {
            logMethod(args, method) {
                const [bindings, msg] = args;
                if (typeof msg === 'string' && CONDENSED_MESSAGES.has(msg) && bindings && typeof bindings === 'object') {
                    const detail = bindings.err?.message ?? 'no details';
                    const from = bindings.key?.remoteJid;
                    console.error(`Baileys: ${msg}${from ? ` (from ${from})` : ''} — ${detail}`);
                    return;
                }
                return method.apply(this, args);
            }
        }
    });
}
