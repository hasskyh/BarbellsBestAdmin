import { config, NON_TOGGLE_CONFIG_KEYS, saveConfig } from '../lib/config.js';
import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reply } from '../lib/wa.js';

// The same set of on/off switches !ping lists back
function toggleableKeys() {
    return Object.keys(config).filter((key) => !NON_TOGGLE_CONFIG_KEYS.has(key) && typeof config[key] === 'boolean');
}

export default {
    name: 'toggle',
    scope: 'any', // works in both group and private chats
    // No configKey — !toggle can't be turned off through itself or config.json,
    // since doing so would only be reversible by hand-editing config.json anyway
    match(body, firstWord) {
        return firstWord === '!toggle';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, await isSuperuserTier(sock, jid, authorId), 'You are not a superuser.')) return;

        const requested = body.split(/\s+/)[1];
        const key = requested
            ? toggleableKeys().find((k) => k.toLowerCase() === requested.toLowerCase())
            : null;

        if (!key) {
            await reply(sock, msg, `Usage: !toggle <name>\n${toggleableKeys().join(', ')}`);
            return;
        }

        config[key] = !config[key];
        saveConfig();
        console.log(`!toggle: ${key} set to ${config[key]} by ${authorId}`);
        await reply(sock, msg, `${config[key] ? '✅' : '❌'} ${key}`);
    }
};
