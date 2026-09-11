import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { reply, resolveRequiredReplyTarget } from '../lib/wa.js';
import { demoteFromCommunityAdmin } from '../lib/community.js';

export default {
    name: 'unadmin',
    scope: 'group',
    configKey: 'unadmin',
    match(body) {
        return body === '!unadmin';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, await isSuperuserTier(sock, jid, authorId), 'You are not a superuser.')) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, "Usage: reply to a message with !unadmin to remove that person's admin status.");
            return;
        }

        // Mirrors !adminme: strip the community role first, otherwise a
        // community admin demoted here alone keeps admin rights over the rest
        // of the community (and every other group in it).
        const scope = (await demoteFromCommunityAdmin(sock, jid, targetId)) ? 'community-wide' : 'this group only';

        try {
            await humanDelay();
            await sock.groupParticipantsUpdate(jid, [targetId], 'demote');
            console.log(`!unadmin: demoted ${targetId} ${scope}`);
        } catch (err) {
            console.error('Failed to unadmin target:', err);
        }
    }
};
