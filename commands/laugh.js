import { isSuperuser, rejectUnlessAuthorized } from '../lib/permissions.js';
import { toggleFunnyMode } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';
import { getQuotedKey } from '../lib/wa.js';

export default {
    name: 'laugh',
    scope: 'group',
    configKey: 'laugh',
    match(body) {
        return body === '!laugh';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuser(authorId), "You're just not that funny")) return;

        const quotedKey = getQuotedKey(msg, botJid);
        if (quotedKey) {
            // Sent as a reply — one-shot laugh at the message being replied to
            await humanDelay();
            await sock.sendMessage(jid, { react: { text: '😂', key: quotedKey } });
            console.log('!laugh: one-shot react on quoted message');
        } else {
            // Sent standalone — toggle auto-laugh mode
            const funny = toggleFunnyMode();
            console.log(`!laugh: auto-react mode toggled ${funny ? 'ON' : 'OFF'}`);
        }
    }
};
