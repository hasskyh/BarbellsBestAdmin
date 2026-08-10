import { isAdminTier } from '../lib/permissions.js';
import { rejectUnlessAuthorized } from '../lib/permissions.js';
import { resolveReplyOrSelfTarget } from '../lib/wa.js';

export default {
    name: 'modme',
    scope: 'group',
    configKey: 'modme',
    match(body) {
        return body === '!modme';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isAdminTier(authorId), 'No')) return;

        // Sent as a reply — mod whoever you're replying to; otherwise mod yourself
        const targetId = resolveReplyOrSelfTarget(msg, authorId);

        try {
            await sock.groupParticipantsUpdate(jid, [targetId], 'promote');
            console.log(`!modme: promoted ${targetId}${targetId === authorId ? ' (self)' : ' (via reply)'}`);
        } catch (err) {
            // Throws if the target is already an admin — harmless, ignore
            console.error('!modme promote failed (likely already admin):', err);
        }
    }
};
