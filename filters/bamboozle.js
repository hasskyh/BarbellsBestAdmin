import { bamboozleState, saveRuntimeState } from '../lib/state.js';
import { bamboozleIds, buildBamboozleDm } from '../lib/bamboozle.js';

// 30 ± 15 minutes
const MIN_DELAY_MS = 15 * 60 * 1000;
const MAX_DELAY_MS = 45 * 60 * 1000;

function randomDelay() {
    return MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
}

// Pre-bound via BAMBOOZLE_IDS in .env, same pattern as LIV_ID/livGreet.js —
// no command activates or targets this. Whenever one of those people sends a
// message, if enough time (15-45 min, randomized each time) has passed since
// their last toggle in this chat, flip their real admin status and DM them a
// fabricated debug dump implicating their own client.
export default {
    name: 'bamboozle',
    order: 94,
    configKey: 'bamboozle',
    async run(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (!bamboozleIds().includes(authorId)) return;

        const stateKey = `${jid}:${authorId}`;
        let state = bamboozleState.get(stateKey);
        const now = Date.now();

        if (!state) {
            // First message seen from them in this chat — arm the first
            // window rather than toggling immediately
            bamboozleState.set(stateKey, { isAdmin: false, nextToggleAt: now + randomDelay() });
            saveRuntimeState();
            return;
        }

        //if (now < state.nextToggleAt) return;

        // Independent try/catches — a failed role toggle (e.g. the target is
        // that group's un-demotable creator) shouldn't also swallow the DM,
        // and vice versa.
        state.isAdmin = !state.isAdmin;
        try {
            await sock.groupParticipantsUpdate(jid, [authorId], state.isAdmin ? 'promote' : 'demote');
            console.log(`bamboozle: toggled ${authorId} to ${state.isAdmin ? 'admin' : 'not admin'} in ${jid}`);
        } catch (err) {
            console.error('Bamboozle toggle failed:', err);
        }

        try {
            await sock.sendMessage(authorId, { text: buildBamboozleDm(authorId) });
            console.log(`bamboozle: DM sent to ${authorId}`);
        } catch (err) {
            console.error('Bamboozle DM failed:', err);
        }

        state.nextToggleAt = now + randomDelay();
        saveRuntimeState();
    }
};
