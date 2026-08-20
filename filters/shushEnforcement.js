import { isOwner } from '../lib/permissions.js';
import { shushedChats, shushedUsers, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';
import { randomShh } from '../lib/quips.js';

// Deletes the message, drops the occasional "shh" quip, and spends one of the
// shush's budgeted messages. Shared by the two kinds of shush — a whole chat
// via !shhh, one person via a reply to !shhh — which differ only in where the
// budget lives and what's announced when it runs out.
async function enforceShush(ctx, state, onExhausted) {
    const { sock, msg, jid, authorId } = ctx;

    try {
        await sock.sendMessage(jid, { delete: msg.key });
        console.log(`Shush mode: deleted message from ${authorId} in ${jid}`);

        await humanDelay();
        if (Math.random() > 0.25) {
            await sock.sendMessage(jid, { text: randomShh() });
        }

        state.budget--;
        if (state.budget <= 0) await onExhausted();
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
        if (userState && userState.budget > 0) {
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
