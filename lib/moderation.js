import { humanDelay } from './time.js';
import { randomQuip } from './quips.js';

// Shared "delete the offending message, warn, punish, drop a quip" sequence
// used by the moderation filters — they're identical except for the warning
// text and whether the punishment is a removal or a demotion.
export async function moderateAndPunish(sock, msg, jid, authorId, { warning, punish, successLog, errorLog }) {
    try {
        await humanDelay();
        await sock.sendMessage(jid, { delete: msg.key });

        await humanDelay();
        await sock.sendMessage(jid, { text: warning, mentions: [authorId] });

        await humanDelay();
        await punish();

        await humanDelay();
        await sock.sendMessage(jid, { text: randomQuip() });

        console.log(successLog);
    } catch (err) {
        console.error(errorLog, err);
    }
}
