import { isBot } from '../lib/botIdentity.js';
import { getSock } from '../lib/connection.js';
import { clearTimers, endDuel, getDuel, startDuel, trackTimer } from '../lib/duels.js';
import { withChatContext } from '../lib/logger.js';
import { displayName } from '../lib/names.js';
import { humanDelay } from '../lib/time.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

const CHALLENGE_LAPSE_MS = 60_000; // an unanswered challenge doesn't sit there forever
const COUNTDOWN_MS = 60_000; // between "duel accepted" and FIRE
const SHOOT_WINDOW_MS = 30_000; // after FIRE, before it's called a no-show

// Reply to someone with !duel to challenge them; they reply !duel back to
// accept. Both then wait for the bot's FIRE and race to !shoot (see
// commands/shoot.js). The challenger's own !duel can't accept its own
// challenge — acceptance is keyed on being the person challenged.
export default {
    name: 'duel',
    scope: 'group',
    configKey: 'duel',
    // firstWord rather than an exact match, so "!duel him" doesn't fall
    // through to the gif search
    match(body, firstWord) {
        return firstWord.toLowerCase() === '!duel';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        const duel = getDuel(jid);

        if (duel?.state === 'challenged' && authorId === duel.targetId) {
            await acceptChallenge(ctx, duel);
            return;
        }

        if (duel) {
            await humanDelay();
            await reply(sock, msg, duel.state === 'challenged'
                ? `${displayName(duel.challengerId)} has already called out ${displayName(duel.targetId)}. Take it up with them once this is done.`
                : 'THERE IS ALREADY A DUEL HAPPENING RIGHT NOW, GET OUT THE WAY');
            return;
        }

        const targetId = getQuotedAuthor(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to someone with !duel to call them out.');
            return;
        }
        if (targetId === authorId) {
            await reply(sock, msg, "You can't duel yourself. Idiot.");
            return;
        }
        // The bot's own messages never come back through the filters, so it
        // could never !shoot — it would lose every duel by no-show
        if (isBot(targetId)) {
            await reply(sock, msg, "I don't duel.");
            return;
        }

        const fresh = startDuel(jid, authorId, targetId);
        console.log(`!duel: ${authorId} called out ${targetId} in ${jid}`);

        await humanDelay();
        await reply(sock, msg, `@${authorId.split('@')[0]} has called out @${targetId.split('@')[0]}.\nReply !duel to accept.`, {
            mentions: [authorId, targetId]
        });

        trackTimer(fresh, setTimeout(() => withChatContext(jid, async () => {
            // Still unanswered — the entry is only cleared here, so a late
            // acceptance after this fires starts a fresh challenge instead
            if (getDuel(jid) !== fresh) return;
            endDuel(jid);
            console.log(`!duel: challenge from ${authorId} to ${targetId} lapsed unanswered in ${jid}`);
            try {
                // Live socket: these timers run a minute or more after they were
                // set, and a reconnect in between leaves the captured one dead
                await getSock()?.sendMessage(jid, {
                    text: `@${targetId.split('@')[0]} never showed.`,
                    mentions: [targetId]
                });
            } catch (err) {
                console.error('Failed to announce a lapsed duel challenge:', err);
            }
        }), CHALLENGE_LAPSE_MS));
    }
};

async function acceptChallenge(ctx, duel) {
    const { sock, jid, authorId } = ctx;
    const { challengerId } = duel;

    // The lapse timer is the only one pending at this point, and it must not
    // fire now that the challenge has been answered
    clearTimers(duel);
    duel.state = 'countdown';
    console.log(`!duel: ${authorId} accepted ${challengerId}'s challenge in ${jid} — FIRE in ${COUNTDOWN_MS}ms`);

    await humanDelay();
    await sock.sendMessage(jid, {
        text: `It's high noon: @${challengerId.split('@')[0]} vs @${authorId.split('@')[0]}.\n60 seconds. READY.`,
        mentions: [challengerId, authorId]
    });

    trackTimer(duel, setTimeout(() => withChatContext(jid, () => callFire(jid, duel)), COUNTDOWN_MS));
}

async function callFire(jid, duel) {
    if (getDuel(jid) !== duel) return; // resolved early (a false start), nothing to call
    duel.state = 'live';
    console.log(`!duel: FIRE called in ${jid}`);

    try {
        await getSock()?.sendMessage(jid, { text: 'FIREEEE!' });
    } catch (err) {
        console.error('Failed to call FIRE:', err);
    }

    trackTimer(duel, setTimeout(() => withChatContext(jid, async () => {
        if (getDuel(jid) !== duel || duel.winnerId) return;
        endDuel(jid);
        console.log(`!duel: nobody fired in ${jid} within ${SHOOT_WINDOW_MS}ms`);
        try {
            // Someone may have fired and missed rather than never firing at all
            await getSock()?.sendMessage(jid, { text: duel.missedBy.size
                ? 'No hits. Nothing settled here.'
                : 'Neither of you fired. Cowards.' });
        } catch (err) {
            console.error('Failed to announce a duel no-show:', err);
        }
    }), SHOOT_WINDOW_MS));
}
