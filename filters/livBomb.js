import { livQueues } from '../lib/state.js';
import { reply } from '../lib/wa.js';

const TRIGGER_CHANCE = 1 / 20; // 5%

// The ticking-time-bomb side of !liv: every message from someone with a
// pending queue has a small chance of popping the next sentence and firing
// it as a reply to that message. One sentence per trigger, oldest queued
// first — never more than one per message even if the roll would somehow
// keep hitting, since each trigger only ever pops a single item.
export default {
    name: 'livBomb',
    // Runs after commands, alongside the other reactive/passive filters —
    // doesn't need to gate or stop anything else.
    order: 92,
    configKey: 'liv',
    async run(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        const stateKey = `${jid}:${authorId}`;
        const queue = livQueues.get(stateKey);
        if (!queue || !queue.length) return;

        if (Math.random() >= TRIGGER_CHANCE) return;

        const sentence = queue.shift();
        if (!queue.length) livQueues.delete(stateKey); // fully drained — clean up

        await reply(sock, msg, `${sentence} 👍`);
        console.log(`!liv: triggered on ${authorId} in ${jid} ("${sentence}"), ${queue.length} pending`);
    }
};
