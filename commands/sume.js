import { superuserTier, saveSuperuserTier } from '../lib/config.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { resolveReplyOrSelfTarget } from '../lib/wa.js';

export default {
    name: 'sume',
    scope: 'group',
    configKey: 'sume',
    match(body) {
        return body === '!sume';
    },
    async handler(ctx) {
        const { sock, msg, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        // Sent as a reply — grant superuser tier to whoever you're replying to; otherwise grant yourself
        const targetId = resolveReplyOrSelfTarget(msg, authorId);

        superuserTier.add(targetId);
        saveSuperuserTier();
        console.log(`!sume: granted superuser tier to ${targetId} (${superuserTier.size} superuser(s) total)`);
    }
};
