import { humanDelay } from './time.js';
import { randomQuip } from './quips.js';

// Shared "delete the offending message, warn, punish, drop a quip" sequence
// used by the moderation filters — they're identical except for the warning
// text and whether/how they punish beyond the delete+warning. `punish` is
// optional — omit it for a filter that should only delete and call the
// person out, without touching their group membership/role.
//
// `mentions` is every jid the warning text @-mentions, defaulting to just the
// offender. WhatsApp renders "@1234" as a real tappable mention only for jids
// listed here — any other @ in the text stays plain unlinked characters, so a
// warning naming a second person has to say so.
export async function moderateAndPunish(sock, msg, jid, authorId, { warning, mentions, punish, successLog, errorLog }) {
    try {
        await humanDelay();
        await sock.sendMessage(jid, { delete: msg.key });

        await humanDelay();
        await sock.sendMessage(jid, { text: warning, mentions: mentions ?? [authorId] });

        if (punish) {
            await humanDelay();
            await punish();
        }

        await humanDelay();
        await sock.sendMessage(jid, { text: randomQuip() });

        console.log(successLog);
    } catch (err) {
        console.error(errorLog, err);
    }
}
