import { mapConcurrent } from '../lib/concurrency.js';
import { ownerId } from '../lib/permissions.js';
import { getRecentMessages } from '../lib/messageStore.js';
import { reply } from '../lib/wa.js';

const DOWNVOTE_COUNT = 3;
const DOWNVOTE_CONCURRENCY = 3;
const DOWNVOTE_EMOJI = '👎';

export default {
    name: 'downvote',
    scope: 'group',
    configKey: 'downvote',
    match(body) {
        return body === '!downvote';
    },
    // Open to everyone, no permission check — it's a joke aimed at the owner
    async handler(ctx) {
        const { sock, msg, jid } = ctx;

        // Only messages seen since the bot's last restart are eligible — see
        // lib/messageStore.js for why (Baileys keeps no history of its own)
        const targets = getRecentMessages(jid)
            .filter((m) => m.authorId === ownerId())
            .slice(-DOWNVOTE_COUNT);

        if (!targets.length) {
            await reply(sock, msg, "No recent messages from the owner to downvote.");
            return;
        }

        const results = await mapConcurrent(targets, DOWNVOTE_CONCURRENCY, (m) =>
            sock.sendMessage(jid, { react: { text: DOWNVOTE_EMOJI, key: m.key } })
        );

        const reactedCount = results.filter(Boolean).length;
        console.log(`!downvote: reacted to ${reactedCount}/${targets.length} of the owner's recent messages in ${jid}`);
    }
};
