import { isBot } from '../lib/botIdentity.js';
import { getSock } from '../lib/connection.js';
import { phoneJidFor } from '../lib/lidMapping.js';
import { isOwner, isSuperuserTier } from '../lib/permissions.js';
import { shushedChats, shushedUsers, saveRuntimeState } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

export const SHUSH_REGEX = /^!s(h+)$/i;

export default {
    name: 'shhh',
    scope: 'group',
    configKey: 'shhh',
    match(body) {
        return SHUSH_REGEX.test(body);
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, body, botJid } = ctx;
        const hCount = body.match(SHUSH_REGEX)[1].length;

        if (!isSuperuserTier(authorId)) {
            // Trying to shush people without permission gets you shushed
            // instead — kicked for h*10 seconds, then added back
            const kickMs = hCount * 10 * 1000;
            try {
                await humanDelay();
                await sock.sendMessage(jid, {
                    text: `⚠️ @${authorId.split('@')[0]} wants some peace and quiet...`,
                    mentions: [authorId]
                });
                await sock.groupParticipantsUpdate(jid, [authorId], 'remove');
                console.log(`!shhh: non-superuser ${authorId} kicked for ${kickMs}ms after trying to use it without permission`);

                setTimeout(async () => {
                    // Phone-number jid: adds by lid are refused outright, and an
                    // invite link is useless to someone who was removed rather
                    // than someone who left (see lib/lidMapping.js)
                    const addBackJid = phoneJidFor(authorId) ?? authorId;
                    // Live socket, not the captured one: !shhhhh is 50 seconds
                    // and more h's is longer, so this timer can easily outlive a
                    // reconnect (see lib/connection.js)
                    const live = getSock();
                    if (!live) {
                        console.error(`!shhh: no live socket to add ${addBackJid} back with`);
                        return;
                    }
                    try {
                        const [result] = await live.groupParticipantsUpdate(jid, [addBackJid], 'add');
                        console.log(`!shhh: adding ${authorId} back as ${addBackJid} after their timeout returned ${result?.status ?? 'unknown'}`);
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

        // Sent as a reply, it shushes only that person; sent standalone, the
        // whole chat as before. Same h-count budget either way.
        const targetId = getQuotedAuthor(msg);
        if (targetId) {
            // The owner is exempt from shush enforcement entirely, and the
            // bot's own messages never reach the filters — either target would
            // be an entry that can never fire
            if (isOwner(targetId)) {
                await reply(sock, msg, "Can't shush the owner.");
                return;
            }
            if (isBot(targetId)) {
                await reply(sock, msg, "Can't shush me.");
                return;
            }

            // Stacks like !liv rather than replacing, so a second !shhh on
            // someone already shushed extends their silence
            const stateKey = `${jid}:${targetId}`;
            const existing = shushedUsers.get(stateKey);
            const budget = (existing?.budget > 0 ? existing.budget : 0) + shushBudget;
            shushedUsers.set(stateKey, { budget, initiatorId: authorId });
            saveRuntimeState();
            console.log(`!shhh: shush mode ON for ${targetId} in ${jid} with a budget of ${budget}, initiated by ${authorId}`);

            await humanDelay();
            await reply(sock, msg, `@${targetId.split('@')[0]} is shushed for their next ${budget} message(s).`, { mentions: [targetId] });
            return;
        }

        shushedChats.set(jid, { budget: shushBudget, initiatorId: authorId });
        saveRuntimeState();
        console.log(`!shhh: shush mode ON for ${jid} with a budget of ${shushBudget}, initiated by ${authorId}`);
    }
};
