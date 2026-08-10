import { getAuthorId, getChatJid, isGroupJid } from './wa.js';

// Baileys keeps no message history of its own, so !burnitall needs its own
// rolling buffer of recent message keys per group, built up as messages
// arrive. This only covers messages seen since the bot's last restart.
const MAX_PER_CHAT = 50;
const recentMessagesByChat = new Map(); // chatJid -> [{ key, authorId }]

// Records messages the bot itself sends too (fromMe), so !burnitall can
// clean those up alongside everyone else's.
export function recordMessage(msg) {
    const chatJid = getChatJid(msg);
    if (!isGroupJid(chatJid)) return;

    let list = recentMessagesByChat.get(chatJid);
    if (!list) {
        list = [];
        recentMessagesByChat.set(chatJid, list);
    }

    list.push({ key: msg.key, authorId: getAuthorId(msg) });
    if (list.length > MAX_PER_CHAT) list.shift();
}

export function getRecentMessages(chatJid) {
    return recentMessagesByChat.get(chatJid) || [];
}
