import { config, knownMembers, saveKnownMembers } from '../lib/config.js';
import { moderateAndPunish } from '../lib/moderation.js';
import { ownerId } from '../lib/permissions.js';
import { removeFromCommunity } from '../lib/community.js';

// Deliberately NOT global. This is used with .test(), and a /g regex carries
// lastIndex between calls — so a message that matched would leave the scan
// starting mid-string on the next unvetted sender's message, which read as
// "no link" and (see below) whitelisted them for good. That is what let a
// chat.whatsapp.com invite through on 2026-08-30.
//
// A strict superset of the old pattern: the http(s):// and www. branches are
// unchanged, and chat.whatsapp.com/x is subsumed by the .com rule below.
// What's new is bare domains — instagram.com/x and bit.ly/x used to sail
// straight past. TLDs are an allowlist rather than \.[a-z]{2,} because a
// false positive removes somebody from the whole community and that can't be
// undone, and "index.js" / "config.json" / "session at 6.30" are ordinary
// things to say in these chats. The second tier (to|it|in|me|us) additionally
// requires a /path, since those double as English words and would otherwise
// fire on a missing space after a full stop — "that was great.it was fun".
const LINK_REGEX = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:(?:com|net|org|io|co|uk|gg|ly|tv|fm|cc|ca|de|fr|es|nl|ru|eu|au|app|dev|shop|store|info|biz|xyz|link|site|online|live)\b(?:\/\S*)?|(?:to|it|in|me|us)\b\/\S*)/i;
const NUMBER_REGEX = /\+[1-9][\d\s.-]{1,14}\d/;
const SELL_OR_TICKET_WORDS = ['sell', 'ticket'];
const ARTIST_WORDS = ['bruno', 'mars', 'ariane', 'grande', 'taylor', 'swift', "dm", "give away", "giving away", "olivia", "rodrigo"];
const SCAM_GIVEAWAY_WORDS = ['giving away', 'free', 'giveaway', 'upgraded my gear'];

// Vets a member's first message in the chat: an unvetted sender posting a
// link or a ticket-scalping keyword combo gets removed; a clean first
// message whitelists them so they're never checked again. Removal is
// community-wide where it can be (see lib/community.js), so a scalper can't
// just hop to the next subgroup. This has to stay one filter (not split into
// a link filter + a keyword filter) because the "clean first message"
// whitelist branch depends on knowing neither check fired for this message.
//
// No owner/superuser exemption, by design — the owner needs to be able to
// remove themselves from knownMembers and test this filter for real.
export default {
    name: 'firstMessageFilter',
    order: 20,
    configKey: null, // gated per-check below (linkFilter/keywordFilter toggles)
    async run(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (knownMembers.has(authorId)) return;

        // Nothing readable to vet — a sticker, an audio note, or a message
        // shape getMessageText doesn't unwrap. Leave them unvetted for next
        // time rather than clearing them on a message we never actually read.
        if (!body.trim()) return;

        const lowerBody = body.toLowerCase();
        const hasSellOrTicket = SELL_OR_TICKET_WORDS.some((word) => lowerBody.includes(word));
        const hasArtist = ARTIST_WORDS.some((word) => lowerBody.includes(word));
        const hasBannedKeyword = (hasSellOrTicket && hasArtist) || SCAM_GIVEAWAY_WORDS.some((word) => lowerBody.includes(word));
        
        const hasLinkOrPhone = LINK_REGEX.test(body) || NUMBER_REGEX.test(body);

        if (config.linkFilter && hasLinkOrPhone) {
            await moderateAndPunish(sock, msg, jid, authorId, {
                warning: `Contact @${ownerId().split('@')[0]} about reversing the ban.`,
                mentions: [authorId, ownerId()].filter(Boolean),
                punish: () => removeFromCommunity(sock, jid, authorId),
                successLog: `Removed ${authorId} for first-message link or phone: "${body}"`,
                errorLog: 'Failed to moderate link message:'
            });
            return;
        }

        if (config.keywordFilter && hasBannedKeyword) {
            await moderateAndPunish(sock, msg, jid, authorId, {
                warning: `Contact @${ownerId().split('@')[0]} about reversing the ban.`,
                punish: () => removeFromCommunity(sock, jid, authorId),
                successLog: `Removed ${authorId} for first-message keyword match: "${body}"`,
                errorLog: 'Failed to moderate scam message:'
            });
            return;
        }

        // Only vouch for somebody once every check that could have caught
        // them actually ran. A toggled-off check has vetted nobody, and this
        // whitelist is permanent — so a link posted while linkFilter was off
        // used to buy the sender a lifetime exemption from it.
        if (!config.linkFilter || !config.keywordFilter) {
            console.log(`Not whitelisting ${authorId} — a first-message check is disabled (linkFilter=${config.linkFilter}, keywordFilter=${config.keywordFilter})`);
            return;
        }

        knownMembers.add(authorId);
        saveKnownMembers();
        console.log(`Whitelisted ${authorId} after a clean first message (${knownMembers.size} known members total)`);
    }
};
