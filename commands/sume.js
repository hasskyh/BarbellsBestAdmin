import { adminTier, saveAdminTier } from '../lib/config.js';
import { isSuperuser } from '../lib/permissions.js';
import { resolveReplyOrSelfTarget } from '../lib/wa.js';

export default {
    name: 'sume',
    scope: 'group',
    configKey: 'sume',
    match(body) {
        return body === '!sume';
    },
    async handler(ctx) {
        const { msg, authorId } = ctx;
        if (!isSuperuser(authorId)) return;

        // Sent as a reply — grant admin tier to whoever you're replying to; otherwise grant yourself
        const targetId = resolveReplyOrSelfTarget(msg, authorId);

        adminTier.add(targetId);
        saveAdminTier();
        console.log(`!sume: granted admin tier to ${targetId} (${adminTier.size} admin(s) total)`);
    }
};
