import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reply, getQuotedKey } from '../lib/wa.js';

export default {
    name: 'delete',
    scope: 'group',
    configKey: 'delete',
    match(body) {
        return body === '!delete';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        const quotedKey = getQuotedKey(msg, botJid);
        if (!quotedKey) {
            await reply(sock, msg, 'Usage: reply to a message with !delete to delete it.');
            return;
        }

        try {
            await sock.sendMessage(jid, { delete: quotedKey });
            console.log(`!delete: deleted message from ${quotedKey.participant || jid}`);
        } catch (err) {
            console.error('Failed to delete message via !delete:', err);
        }
    }
};
