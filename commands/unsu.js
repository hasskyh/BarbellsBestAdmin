import { adminTier, saveAdminTier } from '../lib/config.js';
import { isSuperuser } from '../lib/permissions.js';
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
        if (!isSuperuser(authorId)) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, "Usage: reply to a message with !unsu to revoke that person's admin tier.");
            return;
        }

        adminTier.delete(targetId);
        saveAdminTier();
        console.log(`!unsu: revoked admin tier from ${targetId} (${adminTier.size} admin(s) total)`);
    }
};
