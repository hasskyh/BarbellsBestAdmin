import { adminTier } from './config.js';
import { humanDelay } from './time.js';

// Read lazily rather than cached at module load — see the note in giphy.js
// about env vars and ESM module-evaluation order.
export function ownerId() {
    return process.env.OWNER_ID || '';
}

// Two permission tiers above regular users: the superuser (OWNER_ID, fixed,
// unreachable via any command) and the admin tier (granted/revoked only by
// the superuser via !sume/!unsu). Admin tier gets every OWNER_ID exemption
// below EXCEPT the handful of commands explicitly reserved for the superuser
// (!laugh, !coup, !shhh, !sume, !unsu).
export function isSuperuser(authorId) {
    return authorId === ownerId();
}

export function isAdminTier(authorId) {
    return isSuperuser(authorId) || adminTier.has(authorId);
}

// Sends a snarky rejection reply for commands restricted to a specific
// permission check, and tells the caller to stop handling this command
export async function rejectUnlessAuthorized(sock, msg, isAuthorized, rejectionMessage) {
    if (isAuthorized) return false;
    await humanDelay();
    await sock.sendMessage(msg.key.remoteJid, { text: rejectionMessage }, { quoted: msg });
    return true;
}
