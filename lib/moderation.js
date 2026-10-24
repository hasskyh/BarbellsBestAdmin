import { humanDelay } from './time.js';
import { ownerId } from './permissions.js';
import { phoneJidFor } from './lidMapping.js';
import { displayGroupName } from './groupNames.js';
import { displayName } from './names.js';
import { getAuthorPn, getMessageText } from './wa.js';

// DMs the owner what a filter just did — the log no longer carries filter
// hits, so this is the record. Never throws: a failed alert must not undo or
// mask the moderation itself.
async function alertOwner(sock, msg, jid, authorId, { filterName, action }) {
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
    try {
        await humanDelay();
        await sock.sendMessage(jid, { delete: msg.key });

        if (punish) {
            await humanDelay();
            await punish();
        }

        if (filterName) await alertOwner(sock, msg, jid, authorId, { filterName, action });
    } catch (err) {
        console.error(errorLog, err);
    }
}
