import { superuserTier, saveSuperuserTier } from '../lib/config.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reply, resolveRequiredReplyTarget } from '../lib/wa.js';

export default {
    name: 'unsu',
    scope: 'group',
    // Shares the !sume toggle — config.json has never had a separate "unsu" key
    configKey: 'sume',
    match(body) {
        return body === '!unsu';
    },
    async handler(ctx) {
        const { sock, msg, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, "Usage: reply to a message with !unsu to revoke that person's superuser tier.");
            return;
        }

        superuserTier.delete(targetId);
        saveSuperuserTier();
        console.log(`!unsu: revoked superuser tier from ${targetId} (${superuserTier.size} superuser(s) total)`);
    }
};
