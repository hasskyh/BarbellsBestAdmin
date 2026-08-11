import { isOwner } from '../lib/permissions.js';
import { shushedChats, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';
import { randomShh } from '../lib/quips.js';

// While a chat is "shushed", delete anything anyone but the initiator or the
// owner sends. Returns { stop: true } so the switchboard skips every other
// filter/command for this message — it's getting deleted anyway.
export default {
    name: 'shushEnforcement',
    // Must run before every other filter — while active it deletes anything
    // the message-of-the-moment could otherwise have triggered.
    order: 10,
    configKey: 'shhh',
    async run(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        const shushState = shushedChats.get(jid);
        if (!shushState) return;

        const isExempt = authorId === shushState.initiatorId || isOwner(authorId);
        if (shushState.budget <= 0 || isExempt) return;

        try {
            await sock.sendMessage(jid, { delete: msg.key });
            console.log(`Shush mode: deleted message from ${authorId} in ${jid}`);

            await humanDelay();
            if (Math.random() > 0.25) {
                await sock.sendMessage(jid, { text: randomShh() });
            }

            shushState.budget--;
            if (shushState.budget <= 0) {
                shushedChats.delete(jid);
                console.log(`Shush mode: budget exhausted for ${jid}, turning off`);
                await sock.sendMessage(jid, { text: 'Alright, you can all speak now.' });
            }
            saveRuntimeState();
        } catch (err) {
            console.error('Failed to delete message during shush mode:', err);
        }

        return { stop: true };
    }
};
