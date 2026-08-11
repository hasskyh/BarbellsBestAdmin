import { humanDelay } from './time.js';
import { randomQuip } from './quips.js';

// Shared "delete the offending message, warn, punish, drop a quip" sequence
// used by the moderation filters — they're identical except for the warning
// text and whether/how they punish beyond the delete+warning. `punish` is
// optional — omit it for a filter that should only delete and call the
// person out, without touching their group membership/role.
export async function moderateAndPunish(sock, msg, jid, authorId, { warning, punish, successLog, errorLog }) {
    try {
        await humanDelay();
        await sock.sendMessage(jid, { delete: msg.key });

        await humanDelay();
        await sock.sendMessage(jid, { text: warning, mentions: [authorId] });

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
