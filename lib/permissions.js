import { superuserTier } from './config.js';
import { isGroupAdmin } from './community.js';
import { humanDelay } from './time.js';
import { isGroupJid } from './wa.js';

// Read lazily rather than cached at module load — see the note in giphy.js
// about env vars and ESM module-evaluation order.
export function ownerId() {
    return process.env.OWNER_ID || '';
}

// Two permission tiers above regular users: the owner (OWNER_ID, fixed,
// unreachable via any command) and the superuser tier. Superuser tier gets
// every owner exemption below EXCEPT the handful of commands explicitly
// reserved for the owner (!log, !state).
// The owner's DM arrives under the same @lid as their group messages, so one
// OWNER_ID covers both. The empty-string guard matters: without it, an unset
// OWNER_ID would make every author with no jid the owner.
export function isOwner(authorId) {
    if (!authorId) return false;
    return authorId === ownerId();
}

// Superuser tier, per chat: the owner, anyone in the persisted superuserTier
// set, or — since a WhatsApp admin already has the run of their own chat
// (they can remove/promote/demote members themselves) — whoever holds admin
// rights in the group this command was sent in. That last check only makes
// sense inside a group, so a DM falls back to the owner/tier-set check alone.
export async function isSuperuserTier(sock, jid, authorId) {
    if (isOwner(authorId) || superuserTier.has(authorId)) return true;
    if (!isGroupJid(jid)) return false;
    return isGroupAdmin(sock, jid, authorId);
}

// Sends a rejection reply for commands restricted to a specific permission
// check, and tells the caller to stop handling this command
export async function rejectUnlessAuthorized(sock, msg, isAuthorized, rejectionMessage) {
    if (isAuthorized) return false;
    await humanDelay();
    await sock.sendMessage(msg.key.remoteJid, { text: rejectionMessage }, { quoted: msg });
    return true;
}
