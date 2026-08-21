import { getSock } from '../lib/connection.js';
import { endDuel, getDuel, MAX_SENTENCE_SECONDS } from '../lib/duels.js';
import { displayName } from '../lib/names.js';
import { shushedUsers, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';

// The winner's answer to "how much do you want this person gone?" — a bare
// number, not a command, which is why this is a filter rather than part of
// !shoot. Only the winner's own messages count, and only while their duel is
// waiting on a sentence (commands/shoot.js holds it in 'sentencing' for a
// minute before giving up).
export default {
    name: 'duelSentence',
    // A leading filter, so consuming the number can stop the chain and keep a
    // bare "56" from also being spellchecked or laughed at. Deliberately
    // ordered after firstMessageFilter (20) and bannedWordsFilter (21) —
    // answering a duel shouldn't exempt anyone from being vetted.
    order: 25,
    configKey: 'duel',
    async run(ctx) {
        const { sock, jid, authorId, body } = ctx;

        const duel = getDuel(jid);
        if (duel?.state !== 'sentencing' || authorId !== duel.winnerId) return;

        // Anything that isn't a plain number is left alone: the winner can talk
        // in the chat without every message being read as a sentence, and the
        // offer stays open until they answer or it lapses. A leading minus
        // counts, so "-20" reads as an answer to clamp rather than as chatter.
        const answer = body.trim();
        if (!/^-?\d{1,9}$/.test(answer)) return;

        // Out of range clamps rather than being refused — 250 means "as long as
        // possible", -20 means "don't bother", and neither deserves a lecture
        const seconds = Math.min(Math.max(Number(answer), 0), MAX_SENTENCE_SECONDS);

        const { loserId } = duel;
        endDuel(jid); // consumes the offer and cancels its lapse timer
        console.log(`Duel sentence: ${authorId} gave ${loserId} ${seconds}s in ${jid}`);

        await humanDelay();
        if (seconds === 0) {
            await sock.sendMessage(jid, { text: `${displayName(loserId)} walks free.` });
            return { stop: true };
        }

        // Silence rather than removal. Removing and re-adding is what kept
        // killing the session — see lib/lidMapping.js — and it could never work
        // for anyone whose privacy settings forbid being added back. Deleting
        // their messages for the same stretch costs the server nothing beyond
        // the deletions, works on everybody, and is undone by a clock rather
        // than by asking WhatsApp's permission.
        //
        // filters/shushEnforcement.js does the deleting. A timed entry there is
        // silent: no shh quips, just the messages vanishing.
        const stateKey = `${jid}:${loserId}`;
        shushedUsers.set(stateKey, { until: Date.now() + seconds * 1000, initiatorId: authorId });
        saveRuntimeState();
        console.log(`Duel sentence: ${loserId} silenced for ${seconds}s in ${jid}`);

        await sock.sendMessage(jid, { text: `${displayName(loserId)} has been silenced for ${seconds} seconds.` });

        setTimeout(() => {
            // Left alone if something newer has since replaced or extended it
            const current = shushedUsers.get(stateKey);
            if (!current || current.until > Date.now()) return;

            shushedUsers.delete(stateKey);
            saveRuntimeState();
            console.log(`Duel sentence served: ${loserId} can speak again in ${jid}`);
            getSock()?.sendMessage(jid, { text: `${displayName(loserId)} can speak again.` })
                .catch((err) => console.error('Failed to announce the end of a duel silence:', err));
        }, seconds * 1000);

        return { stop: true };
    }
};
