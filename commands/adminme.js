import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { resolveReplyOrSelfTarget } from '../lib/wa.js';
import { promoteToCommunityAdmin } from '../lib/community.js';

export default {
    name: 'adminme',
    scope: 'group',
    configKey: 'adminme',
    match(body) {
        return body === '!adminme';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, await isSuperuserTier(sock, jid, authorId), 'No')) return;

        // Sent as a reply — make whoever you're replying to an admin; otherwise make yourself one
        const targetId = resolveReplyOrSelfTarget(msg, authorId);

        // Community admin first, since that's the rights that carry across
        // the community's groups — then the plain group promote regardless.
        // The group one isn't redundant: it's the only thing that works
        // outside a community (or when the bot isn't a community admin), and
        // it makes the promotion visible here immediately either way.
        const scope = (await promoteToCommunityAdmin(sock, jid, targetId)) ? 'community-wide' : 'this group only';

        try {
            await sock.groupParticipantsUpdate(jid, [targetId], 'promote');
            console.log(`!adminme: promoted ${targetId} ${scope}${targetId === authorId ? ' (self)' : ' (via reply)'}`);
        } catch (err) {
            // Throws if the target is already an admin — harmless, ignore.
            // Being made a community admin above can be what put them there.
            console.error('!adminme group promote failed (likely already admin):', err);
        }
    }
};
