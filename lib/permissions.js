import { superuserTier } from './config.js';
import { humanDelay } from './time.js';

// Read lazily rather than cached at module load — see the note in giphy.js
// about env vars and ESM module-evaluation order.
export function ownerId() {
    return process.env.OWNER_ID || '';
}

// Two permission tiers above regular users: the owner (OWNER_ID, fixed,
// unreachable via any command) and the superuser tier (granted/revoked only
// by the owner via !sume/!unsu). Superuser tier gets every owner exemption
// below EXCEPT the handful of commands explicitly reserved for the owner
// (!laugh, !coup, !shhh, !sume, !unsu, !burnitall, !liv).
export function isOwner(authorId) {
    return authorId === ownerId();
}

export function isSuperuserTier(authorId) {
    return isOwner(authorId) || superuserTier.has(authorId);
}

// Sends a rejection reply for commands restricted to a specific permission
// check, and tells the caller to stop handling this command
export async function rejectUnlessAuthorized(sock, msg, isAuthorized, rejectionMessage) {
    if (isAuthorized) return false;
    await humanDelay();
    await sock.sendMessage(msg.key.remoteJid, { text: rejectionMessage }, { quoted: msg });
    return true;
}
