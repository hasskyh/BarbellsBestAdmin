import { isSuperuserTier } from '../lib/permissions.js';
import { shushedChats, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';

export const SHUSH_REGEX = /^!s(h+)$/i;

export default {
    name: 'shhh',
    scope: 'group',
    configKey: 'shhh',
    match(body) {
        return SHUSH_REGEX.test(body);
    },
    async handler(ctx) {
        const { sock, jid, authorId, body } = ctx;
        const hCount = body.match(SHUSH_REGEX)[1].length;

        if (!isSuperuserTier(authorId)) {
            // Trying to shush people without permission gets you shushed
            // instead — kicked for h*10 seconds, then added back
            const kickMs = hCount * 10 * 1000;
            try {
                await humanDelay();
                await sock.sendMessage(jid, {
                    text: `⚠️ @${authorId.split('@')[0]} tried to use !shhh without permission — enjoy the timeout.`,
                    mentions: [authorId]
                });
                await sock.groupParticipantsUpdate(jid, [authorId], 'remove');
                console.log(`!shhh: non-superuser ${authorId} kicked for ${kickMs}ms after trying to use it without permission`);

                setTimeout(async () => {
                    try {
                        await sock.groupParticipantsUpdate(jid, [authorId], 'add');
                        console.log(`!shhh: added ${authorId} back after their timeout`);
                    } catch (err) {
                        console.error('Failed to add participant back after !shhh timeout kick:', err);
                    }
                }, kickMs);
            } catch (err) {
                console.error('Failed to kick non-superuser for misusing !shhh:', err);
            }
            return;
        }

        const shushBudget = hCount * 3;
        shushedChats.set(jid, { budget: shushBudget, initiatorId: authorId });
        saveRuntimeState();
        console.log(`!shhh: shush mode ON for ${jid} with a budget of ${shushBudget}, initiated by ${authorId}`);
    }
};
