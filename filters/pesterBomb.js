import { activePesters } from '../lib/state.js';
import { randomPester } from '../lib/quips.js';
import { reply } from '../lib/wa.js';

const TRIGGER_CHANCE = 1 / 10; // 10%

// The reactive side of !pester: every message from someone currently being
// pestered has a small chance of the bot replying with a random line from
// pesters.txt. Unlike livBomb.js there's nothing to drain — this can keep
// firing indefinitely until !unpester turns it off.
//
// No staleness check here — index.js's intake gate already drops anything
// older than 100s before it ever reaches a filter, so nothing stale can
// arrive here in the first place.
export default {
    name: 'pesterBomb',
    // Runs after commands, alongside the other reactive/passive filters —
    // doesn't need to gate or stop anything else.
    order: 93,
    configKey: 'pester',
    async run(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        const stateKey = `${jid}:${authorId}`;
        if (!activePesters.has(stateKey)) return;

        if (Math.random() >= TRIGGER_CHANCE) return;

        await reply(sock, msg, randomPester());
        console.log(`!pester: triggered on ${authorId} in ${jid}`);
    }
};
