import { config, knownMembers, saveKnownMembers } from '../lib/config.js';
import { moderateAndPunish } from '../lib/moderation.js';
import { ownerId } from '../lib/permissions.js';
import { removeFromCommunity } from '../lib/community.js';

const LINK_REGEX = /(https?:\/\/[^\s]+)|(www\.[^\s]+)|(chat\.whatsapp\.com\/[^\s]+)/gi;
const SELL_OR_TICKET_WORDS = ['sell', 'ticket'];
const ARTIST_WORDS = ['bruno', 'mars', 'ariane', 'grande', 'taylor', 'swift', "dm"];

// Vets a member's first message in the chat: an unvetted sender posting a
// link or a ticket-scalping keyword combo gets removed; a clean first
// message whitelists them so they're never checked again. Removal is
// community-wide where it can be (see lib/community.js), so a scalper can't
// just hop to the next subgroup. This has to stay one filter (not split into
// a link filter + a keyword filter) because the "clean first message"
// whitelist branch depends on knowing neither check fired for this message.
export default {
    name: 'firstMessageFilter',
    order: 20,
    configKey: null, // gated per-check below (linkFilter/keywordFilter toggles)
    async run(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (knownMembers.has(authorId)) return;

        const hasLink = LINK_REGEX.test(body);
        const lowerBody = body.toLowerCase();
        const hasSellOrTicket = SELL_OR_TICKET_WORDS.some((word) => lowerBody.includes(word));
        const hasArtist = ARTIST_WORDS.some((word) => lowerBody.includes(word));
        const hasBannedKeyword = hasSellOrTicket && hasArtist;

        if (config.linkFilter && hasLink) {
            await moderateAndPunish(sock, msg, jid, authorId, {
                warning: `⚠️ @${authorId.split('@')[0]} was automatically removed. First-message link posting is restricted. Contact @${ownerId().split('@')[0]} about reversing the ban.`,
                mentions: [authorId, ownerId()].filter(Boolean),
                punish: () => removeFromCommunity(sock, jid, authorId),
                successLog: `Removed ${authorId} for first-message link: "${body}"`,
                errorLog: 'Failed to moderate link message:'
            });
        } else if (config.keywordFilter && hasBannedKeyword) {
            await moderateAndPunish(sock, msg, jid, authorId, {
                warning: `⚠️ @${authorId.split('@')[0]} was automatically removed. No selling Bruno Mars or Ariana Grande tickets here.`,
                punish: () => removeFromCommunity(sock, jid, authorId),
                successLog: `Removed ${authorId} for first-message keyword match (sell/ticket + artist): "${body}"`,
                errorLog: 'Failed to moderate ticket-scalping message:'
            });
        } else {
            knownMembers.add(authorId);
            saveKnownMembers();
            console.log(`Whitelisted ${authorId} after a clean first message (${knownMembers.size} known members total)`);
        }
    }
};
