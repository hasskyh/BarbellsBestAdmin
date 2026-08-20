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
    // Reactive/passive like the rest of the trailing filters: runs after
    // commands, gates nothing. Being after commands is what keeps it from
    // shouting over a shot — !shoot resolves the duel first, so there's no
    // countdown left to warn about by the time this runs.
    order: 94,
    configKey: 'duel',
    async run(ctx) {
        const { sock, jid, authorId } = ctx;
        const duel = getDuel(jid);
        if (duel?.state !== 'countdown') return;

        // Bystanders only: the duellists are the ones being cleared away from,
        // not warned. This is also what keeps the bot from shouting at the
        // acceptance message — that's the target's own !duel, the very message
        // that flips the state to countdown, and trailing filters run on it.
        if (isParticipant(duel, authorId)) return;

        if (Math.random() >= WARNING_CHANCE) return;

        await humanDelay();
        await sock.sendMessage(jid, { text: randomDuelWarning() });
        console.log(`Duel countdown warning fired in ${jid}`);
    }
};
