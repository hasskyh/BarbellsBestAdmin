import { endDuel, getDuel, MAX_SENTENCE_SECONDS } from '../lib/duels.js';
import { phoneJidFor } from '../lib/lidMapping.js';
import { withChatContext } from '../lib/logger.js';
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

        // Announced before the removal, so the loser reads their sentence
        await sock.sendMessage(jid, { text: `${displayName(loserId)} has been banned for ${seconds} seconds.` });

        // Whether the removal actually happened decides everything after it. In
        // a chat where the bot isn't an admin this fails (WhatsApp answers 500,
        // its catch-all for "no"), and without checking, the bot announced a
        // ban that never happened and then "added back" somebody who had never
        // left — which is its own error, a 409.
        let removed = false;
        try {
            const [result] = await sock.groupParticipantsUpdate(jid, [loserId], 'remove');
            removed = result?.status === '200';
            if (!removed) console.error(`Removing ${loserId} returned status ${result?.status ?? 'unknown'}`);
        } catch (err) {
            console.error(`Failed to remove ${displayName(loserId)}:`, err);
        }

        if (!removed) {
            await humanDelay();
            await sock.sendMessage(jid, { text: `...or they would have been, if I could throw anyone out of here. Not an admin. ${displayName(loserId)} lives.` });
            return { stop: true };
        }

        setTimeout(() => withChatContext(jid, async () => {
            // By phone-number jid, which is the only form that works: every
            // add by lid has been refused (the server answers 400 inside a
            // 500), and every add by phone number has gone through. An invite
            // link is no substitute — WhatsApp won't let somebody an admin
            // removed rejoin by link. See lib/lidMapping.js for the caveat
            // about sessions dying near an add.
            const addBackJid = phoneJidFor(loserId) ?? loserId;
            let added = false;
            try {
                const [result] = await sock.groupParticipantsUpdate(jid, [addBackJid], 'add');
                added = result?.status === '200';
                console.log(`Duel sentence served: adding ${loserId} back as ${addBackJid} after ${seconds}s returned ${result?.status ?? 'unknown'}`);
            } catch (err) {
                console.error(`Failed to add ${addBackJid} back after their ${seconds}s:`, err);
            }
            if (added) return;

            // Nothing the bot can do from here — a link won't work for someone
            // who was removed, so ask the humans
            try {
                await sock.sendMessage(jid, {
                    text: `I can't get @${loserId.split('@')[0]} back in — an admin will have to add them.`,
                    mentions: [loserId]
                });
            } catch (err) {
                console.error('Failed to report a failed re-add:', err);
            }
        }), seconds * 1000);

        return { stop: true };
    }
};
