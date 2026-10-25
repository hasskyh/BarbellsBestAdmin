import { humanDelay } from './time.js';
import { ownerId } from './permissions.js';
import { phoneJidFor } from './lidMapping.js';
import { displayGroupName } from './groupNames.js';
import { displayName } from './names.js';
import { getAuthorPn, getMessageText } from './wa.js';

// DMs the owner what a filter just did — the log no longer carries filter
// hits, so this is the record. Never throws: a failed alert must not undo or
// mask the moderation itself.
async function alertOwner(sock, msg, jid, authorId, { filterName, action, outcomes }) {
    const owner = ownerId();
    if (!owner) return;

    const phoneJid = getAuthorPn(msg) || phoneJidFor(authorId);
    const phone = phoneJid ? `+${phoneJid.split('@')[0]}` : `unknown (${authorId})`;
    const text = [
        `🚨 ${filterName}: ${action}`,
        `Name: ${displayName(authorId)}`,
        `Phone: ${phone}`,
        `Time: ${new Date().toISOString()}`,
        `Group: ${displayGroupName(jid)}`,
        `Chat: ${jid}`,
        `Result: ${outcomes.join(', ')}`,
        `Message: ${getMessageText(msg)}`
    ].join('\n');

    try {
        await sock.sendMessage(owner, { text });
    } catch (err) {
        console.error('Failed to alert the owner:', err);
    }
}

// Shared "delete the offending message, warn, punish, drop a quip" sequence
// used by the moderation filters — they're identical except for the warning
// text and whether/how they punish beyond the delete+warning. `punish` is
// optional — omit it for a filter that should only delete and call the
// person out, without touching their group membership/role.
//
// `filterName`/`action`, when given, trigger an owner DM with the offender's
// details (see alertOwner).
//
// `mentions` is every jid the warning text @-mentions, defaulting to just the
// offender. WhatsApp renders "@1234" as a real tappable mention only for jids
// listed here — any other @ in the text stays plain unlinked characters, so a
// warning naming a second person has to say so.
export async function moderateAndPunish(sock, msg, jid, authorId, { warning, mentions, punish, errorLog, filterName, action }) {
    // Each step is attempted regardless of the others, and the owner is told how
    // every one went. Previously a failed removal threw past everything after
    // it, so the owner got no alert exactly when a ban hadn't worked.
    const outcomes = [];

    // sendMessage resolves once the revoke is *sent*, not once WhatsApp has
    // honoured it, so a silently ignored delete looks identical to a good one.
    // It's therefore sent a second time after the punishment (below).
    const tryDelete = async () => {
        try {
            await sock.sendMessage(jid, { delete: msg.key });
            return true;
        } catch (err) {
            console.error(errorLog, err);
            return false;
        }
    };

    await humanDelay();
    outcomes.push(`delete: ${(await tryDelete()) ? 'sent' : 'FAILED'}`);

    if (punish) {
        await humanDelay();
        try {
            await punish();
            outcomes.push('removal: done');
        } catch (err) {
            console.error(errorLog, err);
            outcomes.push('removal: FAILED');
        }
    }

    await humanDelay();
    outcomes.push(`delete retry: ${(await tryDelete()) ? 'sent' : 'FAILED'}`);

    if (filterName) await alertOwner(sock, msg, jid, authorId, { filterName, action, outcomes });
}
