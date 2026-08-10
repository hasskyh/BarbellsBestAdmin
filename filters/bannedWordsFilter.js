import { config } from '../lib/config.js';
import { isSuperuserTier } from '../lib/permissions.js';
import { moderateAndPunish } from '../lib/moderation.js';

// Unlike firstMessageFilter, this applies to every message from everyone
// (except superuser tier), not just a member's unvetted first message.
export default {
    name: 'bannedWordsFilter',
    order: 21,
    configKey: 'bannedWordsFilter',
    async run(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (isSuperuserTier(authorId)) return;

        const lowerBody = body.toLowerCase();
        const matchedWord = config.bannedWords.find((word) => lowerBody.includes(word.toLowerCase()));
        if (!matchedWord) return;

        console.log(`Banned word "${matchedWord}" matched from ${authorId}: "${body}"`);
        // Demote rather than remove — a no-op if they weren't an admin
        await moderateAndPunish(sock, msg, jid, authorId, {
            warning: `⚠️ @${authorId.split('@')[0]} used a banned word.`,
            punish: () => sock.groupParticipantsUpdate(jid, [authorId], 'demote'),
            successLog: `Demoted ${authorId} for banned word "${matchedWord}"`,
            errorLog: 'Failed to moderate banned-word message:'
        });
    }
};
