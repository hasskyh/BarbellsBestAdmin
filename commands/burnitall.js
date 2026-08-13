import { mapConcurrent } from '../lib/concurrency.js';
import { isOwner, isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { getRecentMessages } from '../lib/messageStore.js';

const BURN_CONCURRENCY = 5;

export default {
    name: 'burnitall',
    scope: 'group',
    configKey: 'burnitall',
    match(body) {
        return body.toLowerCase() === '!burnitall';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        // Only messages seen since the bot's last restart are eligible — see
        // lib/messageStore.js for why (Baileys keeps no history of its own)
        const toDelete = getRecentMessages(jid)
            .filter((m) => m.key.id !== msg.key.id)
            .filter((m) => !isOwner(m.authorId))
            .slice(-10);

        const results = await mapConcurrent(toDelete, BURN_CONCURRENCY, async (m) => {
            await sock.sendMessage(jid, { delete: m.key });
            return true;
        });

        const deletedCount = results.filter(Boolean).length;
        console.log(`!burnitall: deleted ${deletedCount}/${toDelete.length} messages in ${jid}`);
    }
};
