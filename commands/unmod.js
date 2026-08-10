import { isAdminTier } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { reply, resolveRequiredReplyTarget } from '../lib/wa.js';

export default {
    name: 'unmod',
    scope: 'group',
    configKey: 'unmod',
    match(body) {
        return body === '!unmod';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (!isAdminTier(authorId)) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, "Usage: reply to a message with !unmod to remove that person's admin status.");
            return;
        }

        try {
            await humanDelay();
            await sock.groupParticipantsUpdate(jid, [targetId], 'demote');
            console.log(`!unmod: demoted ${targetId}`);
        } catch (err) {
            console.error('Failed to unmod target:', err);
        }
    }
};
