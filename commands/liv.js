import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { livQueues, saveRuntimeState } from '../lib/state.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

export default {
    name: 'liv',
    scope: 'group',
    configKey: 'liv',
    match(body, firstWord) {
        return firstWord === '!liv';
    },
    // A ticking time bomb: queues a sentence for the person you're replying
    // to. Every message they send afterward has a small chance (see
    // filters/livBomb.js) of popping the next queued sentence and firing it
    // as a reply. Calling !liv again on the same person stacks another
    // sentence onto their queue rather than replacing it — safe to stack
    // since the queue only ever drains, never loops.
    async handler(ctx) {
        const { sock, msg, jid, body, firstWord, authorId, botJid } = ctx;

        const targetId = getQuotedAuthor(msg);
        const sentence = body.slice(firstWord.length).trim();
        if (!targetId || !sentence) {
            await reply(sock, msg, 'Usage: reply to someone with !liv <sentence>');
            return;
        }

        // The bot's own messages never get dispatched back through the
        // filters (see index.js), so a queue targeting it would just sit
        // dead forever — refuse outright rather than leave inert clutter.
        if (targetId === botJid) {
            await reply(sock, msg, "Can't !liv the bot itself.");
            return;
        }

        const stateKey = `${jid}:${targetId}`;
        let queue = livQueues.get(stateKey);
        if (!queue) {
            queue = [];
            livQueues.set(stateKey, queue);
        }
        queue.push(sentence);
        saveRuntimeState();

        console.log(`!liv: queued "${sentence}" for ${targetId} in ${jid} (${queue.length} pending)`);
    }
};
