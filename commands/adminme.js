import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { resolveReplyOrSelfTarget } from '../lib/wa.js';

export default {
    name: 'adminme',
    scope: 'group',
    configKey: 'adminme',
    match(body) {
        return body === '!adminme';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'No')) return;

        // Sent as a reply — make whoever you're replying to an admin; otherwise make yourself one
        const targetId = resolveReplyOrSelfTarget(msg, authorId);

        try {
            await sock.groupParticipantsUpdate(jid, [targetId], 'promote');
            console.log(`!adminme: promoted ${targetId}${targetId === authorId ? ' (self)' : ' (via reply)'}`);
        } catch (err) {
            // Throws if the target is already an admin — harmless, ignore
            console.error('!adminme promote failed (likely already admin):', err);
        }
    }
};
