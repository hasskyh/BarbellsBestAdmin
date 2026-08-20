import { getDuel, isParticipant } from '../lib/duels.js';
import { randomDuelWarning } from '../lib/quips.js';
import { humanDelay } from '../lib/time.js';

const WARNING_CHANCE = 0.25;

// While a duel's countdown is running, a bystander talking in the chat has a
// 1-in-4 chance of getting shouted at to clear the area. Countdown only — a
// challenge nobody has accepted yet isn't dangerous, and once FIRE has been
// called (state 'live') the filter goes quiet, since by then the only messages
// that matter are the two !shoots racing each other.
export default {
    name: 'duelWarning',
    order: 96,
    configKey: 'duel',
    async run(ctx) {
        const { sock, jid, authorId } = ctx;
        const duel = getDuel(jid);
        if (duel?.state !== 'countdown') return;

        if (isParticipant(duel, authorId)) return;

        if (Math.random() >= WARNING_CHANCE) return;

        await humanDelay();
        await sock.sendMessage(jid, { text: randomDuelWarning() });
        console.log(`Duel countdown warning fired in ${jid}`);
    }
};
