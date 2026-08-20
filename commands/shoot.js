import { endDuel, getDuel, isParticipant, opponentOf } from '../lib/duels.js';
import { withChatContext } from '../lib/logger.js';
import { displayName } from '../lib/names.js';
import { isOwner } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';

const DOWN_MS = 10_000; // how long the loser spends out of the group

export default {
    name: 'shoot',
    scope: 'group',
    // Shares !duel's toggle — there's no point in one working without the other
    configKey: 'duel',
    match(body, firstWord) {
        return firstWord.toLowerCase() === '!shoot';
    },
    async handler(ctx) {
        const { sock, jid, authorId } = ctx;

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

        // Firing during the countdown is a false start, and loses — otherwise
        // spamming !shoot before FIRE would be the winning strategy
        const falseStart = duel.state === 'countdown';
        const winnerId = falseStart ? opponentOf(duel, authorId) : authorId;
        const loserId = falseStart ? authorId : opponentOf(duel, authorId);
        duel.winnerId = winnerId;
        endDuel(jid); // also cancels the pending FIRE / no-show timers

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

        // The owner is unreachable through any command (see lib/permissions.js),
        // and losing a duel is no reason to risk not getting them back in
        if (isOwner(loserId)) {
            await humanDelay();
            await sock.sendMessage(jid, { text: `${resultLine}` });
            return;
        }

        try {
            await sock.groupParticipantsUpdate(jid, [loserId], 'remove');
            console.log(`!shoot: ${loserId} is down for ${DOWN_MS}ms`);
        } catch (err) {
            console.error('Failed to remove the duel loser:', err);
        }

        // Announced after the re-add rather than before it, so the loser is
        // back in the room to see who beat them
        setTimeout(() => withChatContext(jid, async () => {
            try {
                await sock.groupParticipantsUpdate(jid, [loserId], 'add');
                console.log(`!shoot: added ${loserId} back after their ${DOWN_MS}ms`);
            } catch (err) {
                console.error('Failed to add the duel loser back:', err);
            }

            try {
                await sock.sendMessage(jid, { text: resultLine });
            } catch (err) {
                console.error('Failed to announce the duel result:', err);
            }
        }), DOWN_MS);
    }
};
