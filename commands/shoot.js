import { getSock } from '../lib/connection.js';
import { clearTimers, endDuel, getDuel, isParticipant, opponentOf, trackTimer, MAX_SENTENCE_SECONDS } from '../lib/duels.js';
import { withChatContext } from '../lib/logger.js';
import { displayName } from '../lib/names.js';
import { isOwner } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { getQuotedAuthor } from '../lib/wa.js';

const SENTENCE_WINDOW_MS = 60_000; // how long the winner has to name a number
const MISFIRE_CHANCE = 0.05; // every shot after FIRE can go wide

export default {
    name: 'shoot',
    scope: 'group',
    // Shares !duel's toggle — there's no point in one working without the other
    configKey: 'duel',
    match(body, firstWord) {
        return firstWord.toLowerCase() === '!shoot';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;

        // Everything from here to the winnerId assignment is synchronous on
        // purpose. index.js dispatches messages concurrently rather than
        // awaiting each in turn, so both duellists' !shoot handlers can be in
        // flight at once — the winner has to be settled in a single
        // uninterrupted step. The first handler to reach the assignment owns
        // the shot; the other finds it taken and bails. Slipping an await in
        // above it would open the gap that lets both win.
        const duel = getDuel(jid);
        if (!duel || duel.winnerId || !isParticipant(duel, authorId)) return;
        if (duel.state !== 'countdown' && duel.state !== 'live') return;
        if (duel.missedBy.has(authorId)) return; // one shot each

        // Firing during the countdown is a false start, and loses — otherwise
        // spamming !shoot before FIRE would be the winning strategy
        const falseStart = duel.state === 'countdown';
        const opponentId = opponentOf(duel, authorId);

        // Aim, taken from who the !shoot was sent as a reply to: aimed at the
        // opponent it can't miss, aimed at anyone else it can't land, and fired
        // blind (no reply) it takes the standing 5%. "Anyone else" includes the
        // bot, so replying to its own FIREEEE! is a guaranteed miss.
        const aimedAt = getQuotedAuthor(msg);
        const misfireChance = aimedAt === null ? MISFIRE_CHANCE : aimedAt === opponentId ? 0 : 1;

        // A shot can go wide. Deliberately not rolled for a false start:
        // that's a disqualification, not a shot. The roll and its bookkeeping
        // stay inside the same synchronous stretch as the claim below, so two
        // simultaneous shots can't both be counted as the last one to miss.
        if (!falseStart && Math.random() < misfireChance) {
            duel.missedBy.add(authorId);
            const bothMissed = duel.missedBy.size === 2;
            if (bothMissed) clearTimers(duel);

            console.log(`!shoot: ${authorId} misfired in ${jid}${bothMissed ? ' — both missed, draw' : ''}`);

            await humanDelay();
            await sock.sendMessage(jid, { text: `${displayName(authorId)} missed their shot.` });

            if (bothMissed) {
                endDuel(jid);
                await humanDelay();
                await sock.sendMessage(jid, { text: "Both shots went wide. Guess that's a draw." });
            }
            return;
        }
        const winnerId = falseStart ? opponentId : authorId;
        const loserId = falseStart ? authorId : opponentId;
        duel.winnerId = winnerId;
        duel.loserId = loserId;
        // Moved to sentencing in the same synchronous step as the claim, not
        // after the announcements below: those are separated by humanDelay
        // pauses, and a winner quick enough to fire off their number in that
        // gap would otherwise have it ignored
        duel.state = 'sentencing';
        clearTimers(duel); // the pending FIRE / no-show timers are moot now

        console.log(`!shoot: ${winnerId} beat ${loserId} in ${jid}${falseStart ? ' (false start)' : ''}`);

        const resultLine = falseStart
            ? `${displayName(winnerId)} wins by forfeit.`
            : `Nice shot, ${displayName(winnerId)}.`;

        await humanDelay();
        if (falseStart) {
            await sock.sendMessage(jid, {
                text: `@${loserId.split('@')[0]} drew before FIRE...`,
                mentions: [loserId]
            });
        }

        // Said before anyone is removed, so the loser is still in the room to
        // read who beat them
        await humanDelay();
        await sock.sendMessage(jid, { text: resultLine });

        // The owner is unreachable through any command (see lib/permissions.js),
        // and losing a duel is no reason to risk not getting them back in
        if (isOwner(loserId)) {
            endDuel(jid);
            return;
        }

        // The winner names the sentence — filters/duelSentence.js picks up
        // their number from here
        await humanDelay();
        await sock.sendMessage(jid, { text: `On a scale from 0-${MAX_SENTENCE_SECONDS}, how much do you want this person dead?` });

        trackTimer(duel, setTimeout(() => withChatContext(jid, async () => {
            if (getDuel(jid) !== duel || duel.state !== 'sentencing') return;
            endDuel(jid);
            console.log(`!shoot: ${winnerId} never named a sentence in ${jid} — ${loserId} walks`);
            try {
                // Live socket — a minute has passed since this was scheduled
                await getSock()?.sendMessage(jid, { text: `No answer. ${displayName(loserId)} walks free.` });
            } catch (err) {
                console.error('Failed to announce a lapsed duel sentence:', err);
            }
        }), SENTENCE_WINDOW_MS));
    }
};
