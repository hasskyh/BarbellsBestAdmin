import { getSock } from '../lib/connection.js';
import { endDuel, getDuel, MAX_SENTENCE_SECONDS } from '../lib/duels.js';
import { phoneJidFor } from '../lib/lidMapping.js';
import { displayName } from '../lib/names.js';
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

        // Deliberately the same shape as the !sh kick in commands/shhh.js,
        // which does the same remove-then-add and has never once killed the
        // session: one try block around the announcement, the removal and the
        // scheduling; a plain setTimeout for the add with no chat-context
        // wrapper; the result read but not branched on. If a duel still dies
        // with the two written this similarly, the difference isn't in the code.
        try {
            await humanDelay();
            await sock.sendMessage(jid, { text: `${displayName(loserId)} has been banned for ${seconds} seconds.` });
            await sock.groupParticipantsUpdate(jid, [loserId], 'remove');
            console.log(`Duel sentence: removed ${loserId} from ${jid} for ${seconds}s`);

            setTimeout(async () => {
                const addBackJid = phoneJidFor(loserId) ?? loserId;
                // Read the socket at fire time rather than closing over the one
                // that was current when the sentence was passed: a reconnect in
                // between replaces the instance, and the old one is dead —
                // "Connection Closed" is what that looks like. Same reasoning as
                // lib/reminders.js.
                const live = getSock();
                if (!live) {
                    console.error(`No live socket to add ${addBackJid} back with`);
                    return;
                }
                try {
                    const [result] = await live.groupParticipantsUpdate(jid, [addBackJid], 'add');
                    console.log(`Duel: adding ${loserId} back as ${addBackJid} after ${seconds}s returned ${result?.status ?? 'unknown'}`);
                } catch (err) {
                    console.error('Failed to add the duel loser back:', err);
                }
            }, seconds * 1000);
        } catch (err) {
            // Where a non-admin group lands: the removal throws a 500, and the
            // sentence has already been announced, so correct it
            console.error(`Failed to remove ${displayName(loserId)}:`, err);
            try {
                await humanDelay();
                await sock.sendMessage(jid, { text: `...or they would have been, if I could throw anyone out of here. Not an admin.` });
            } catch (sendErr) {
                console.error('Failed to report a failed removal:', sendErr);
            }
        }

        return { stop: true };
    }
};
