import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { reply, resolveRequiredReplyTarget } from '../lib/wa.js';

export default {
    name: 'unadmin',
    scope: 'group',
    configKey: 'unadmin',
    match(body) {
        return body === '!unadmin';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, "Usage: reply to a message with !unadmin to remove that person's admin status.");
            return;
        }

        try {
            await humanDelay();
            await sock.groupParticipantsUpdate(jid, [targetId], 'demote');
            console.log(`!unadmin: demoted ${targetId}`);
        } catch (err) {
            console.error('Failed to unadmin target:', err);
        }
    }
};
