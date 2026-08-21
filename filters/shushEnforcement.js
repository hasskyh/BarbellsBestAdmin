import { isOwner } from '../lib/permissions.js';
import { shushedChats, shushedUsers, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';
import { randomShh } from '../lib/quips.js';

// A shush is measured either in messages or in time, and both kinds live in
// the same maps: !shhh hands out a budget of messages, a lost duel hands out a
// stretch of seconds (filters/duelSentence.js). A budgeted one is spent by
// being used; a timed one just expires.
function isShushActive(state) {
    if (typeof state.until === 'number') return Date.now() < state.until;
    return state.budget > 0;
}

// Deletes the message, drops the occasional "shh" quip, and spends one of the
// shush's budgeted messages if it's the budgeted kind. Shared by every kind of
// shush — a whole chat via !shhh, one person via a reply to !shhh, a duel
// loser — which differ only in where the allowance lives and what's announced
// when it runs out.
async function enforceShush(ctx, state, onExhausted) {
    const { sock, msg, jid, authorId } = ctx;

    try {
        await sock.sendMessage(jid, { delete: msg.key });
        console.log(`Shush mode: deleted message from ${authorId} in ${jid}`);

        // Budgeted shushes are !shhh's: the bot noisily hushing a room, so it
        // quips, and each deleted message spends one of the allowance. A timed
        // one is a duel loser's, and should just be silence — announced when it
        // starts and when it ends, never on every deletion — with the clock
        // doing the spending.
        if (typeof state.budget === 'number') {
            await humanDelay();
            if (Math.random() > 0.25) {
                await sock.sendMessage(jid, { text: randomShh() });
            }

            state.budget--;
            if (state.budget <= 0) await onExhausted();
        }
        saveRuntimeState();
    } catch (err) {
        console.error('Failed to delete message during shush mode:', err);
    }

    return { stop: true };
}

// While a chat is "shushed", delete anything anyone but the initiator or the
// owner sends; while a single person is shushed, delete only theirs. Returns
// { stop: true } so the switchboard skips every other filter/command for this
// message — it's getting deleted anyway.
export default {
    name: 'shushEnforcement',
    // Must run before every other filter — while active it deletes anything
    // the message-of-the-moment could otherwise have triggered.
    order: 10,
    configKey: 'shhh',
    async run(ctx) {
        const { sock, jid, authorId } = ctx;

        // Never shushable, by either kind — so !shhh refuses to target them
        // rather than writing an entry that could never fire
        if (isOwner(authorId)) return;

        // A shush aimed at this person takes precedence over a chat-wide one:
        // same treatment, but only their own budget is spent, so a reply-shush
        // can't quietly drain the chat's countdown (or vice versa).
        const userKey = `${jid}:${authorId}`;
        const userState = shushedUsers.get(userKey);

        // A timed shush that has run out is tidied up here rather than by a
        // timer, so one that outlived a restart still clears itself
        if (userState && !isShushActive(userState)) {
            shushedUsers.delete(userKey);
            saveRuntimeState();
        } else if (userState) {
            return enforceShush(ctx, userState, async () => {
                shushedUsers.delete(userKey);
                console.log(`Shush mode: budget exhausted for ${authorId} in ${jid}, turning off`);
                await sock.sendMessage(jid, {
                    text: `Alright @${authorId.split('@')[0]}, you can speak now.`,
                    mentions: [authorId]
                });
            });
        }

        const chatState = shushedChats.get(jid);
        if (!chatState || chatState.budget <= 0) return;
        if (authorId === chatState.initiatorId) return;

        return enforceShush(ctx, chatState, async () => {
            shushedChats.delete(jid);
            console.log(`Shush mode: budget exhausted for ${jid}, turning off`);
            await sock.sendMessage(jid, { text: 'Alright, you can all speak now.' });
        });
    }
};
