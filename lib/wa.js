import { isBot } from './botIdentity.js';

export function isGroupJid(jid) {
    return typeof jid === 'string' && jid.endsWith('@g.us');
}

export function getChatJid(msg) {
    return msg.key.remoteJid;
}

// For a group message this is the actual sender within the group; for a DM
// it's just the other side of the chat (there's no separate "author")
export function getAuthorId(msg) {
    return msg.key.participant || msg.key.remoteJid;
}

// The same sender's phone-number jid, which lid-addressed groups carry
// alongside the lid. Undefined when WhatsApp didn't include one — see
// lib/lidMapping.js for why it's worth hoarding. Baileys 7.x renamed these to
// participantAlt/remoteJidAlt ("the other addressing form", whichever that is),
// so all four names are accepted and the recorder discards anything that isn't
// actually a phone number.
export function getAuthorPn(msg) {
    return msg.key.participantAlt || msg.key.remoteJidAlt || msg.key.participantPn || msg.key.senderPn || undefined;
}

// A reaction (👍 etc.) arrives through the same messages.upsert stream as a
// real message, keyed by whoever reacted — so left unchecked it looks like
// any other message to a filter that doesn't itself inspect the body.
export function isReactionMessage(msg) {
    return Boolean(msg.message?.reactionMessage);
}

export function getMessageText(msg) {
    const m = msg.message;
    if (!m) return '';
    return m.conversation
        || m.extendedTextMessage?.text
        || m.imageMessage?.caption
        || m.videoMessage?.caption
        || '';
}

// contextInfo (reply/quote metadata) hangs off whichever message type wraps
// it — extendedTextMessage for a plain-text reply, imageMessage for a reply
// with a caption, etc. — so scan for it rather than assuming a shape.
function findContextInfo(msg) {
    const content = msg.message;
    if (!content) return undefined;
    for (const value of Object.values(content)) {
        if (value && typeof value === 'object' && value.contextInfo?.stanzaId) return value.contextInfo;
    }
    return undefined;
}

// JIDs @-mentioned in the message, e.g. to check whether the bot itself was
// tagged — contextInfo carries this on ANY message, reply or not, so this
// scans separately from findContextInfo above (which only matches a
// reply's contextInfo, since it requires a stanzaId)
export function getMentionedJids(msg) {
    const content = msg.message;
    if (!content) return [];
    for (const value of Object.values(content)) {
        if (value && typeof value === 'object' && value.contextInfo?.mentionedJid) {
            return value.contextInfo.mentionedJid;
        }
    }
    return [];
}

// Sender JID of the message being replied to, or null if this message
// wasn't sent as a reply
export function getQuotedAuthor(msg) {
    const ctx = findContextInfo(msg);
    if (!ctx) return null;
    return ctx.participant || getChatJid(msg);
}

// Full message key for the quoted message, e.g. for !delete/!burnitall-style
// deletion or reacting to it. fromMe goes through isBot() rather than a jid
// passed in by the caller: the bot has both a phone-number and a lid identity
// (see lib/botIdentity.js), and in these lid-addressed groups its own quoted
// messages arrive under the lid — so comparing against a single jid marked
// them as somebody else's.
export function getQuotedKey(msg) {
    const ctx = findContextInfo(msg);
    if (!ctx) return null;
    const chatJid = getChatJid(msg);
    const participant = ctx.participant || undefined;
    return {
        remoteJid: chatJid,
        id: ctx.stanzaId,
        fromMe: isBot(participant || chatJid),
        participant: isGroupJid(chatJid) ? participant : undefined
    };
}

// A minimal stand-in for the quoted WAMessage, sufficient for passing as
// Baileys' `quoted` send option (forwards a reply on to whatever the command
// message itself was replying to, e.g. gif.js). Null if not a reply.
export function getQuotedStub(msg) {
    const ctx = findContextInfo(msg);
    if (!ctx) return null;
    return { key: getQuotedKey(msg), message: ctx.quotedMessage };
}

// Resolves who a command should act on: whoever's message is being replied
// to, or the sender themselves if it wasn't sent as a reply
export function resolveReplyOrSelfTarget(msg, authorId) {
    return getQuotedAuthor(msg) || authorId;
}

// Same, but for commands that can ONLY be used as a reply — returns null
// when it wasn't, so the caller can show a usage hint
export function resolveRequiredReplyTarget(msg) {
    return getQuotedAuthor(msg);
}

export function reply(sock, msg, text, extra = {}) {
    return sock.sendMessage(getChatJid(msg), { text, ...extra }, { quoted: msg });
}
