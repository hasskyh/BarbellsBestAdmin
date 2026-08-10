import fs from 'fs';
import { fromRoot } from '../lib/paths.js';

const KYS_STICKER_FILE = fromRoot('assets', 'kys.webp'); // save the actual sticker file here

export default {
    name: 'kys',
    scope: 'group',
    configKey: 'kys',
    match(body) {
        return body === '!kys';
    },
    async handler(ctx) {
        const { sock, jid } = ctx;
        try {
            // No humanDelay here — the media upload round-trip to WhatsApp's
            // servers already takes a few seconds on its own, so an extra
            // artificial delay on top just made this feel sluggish.
            const sticker = fs.readFileSync(KYS_STICKER_FILE);
            await sock.sendMessage(jid, { sticker });
            console.log('!kys: sticker sent');
        } catch (err) {
            console.error('Failed to send kys sticker (is kys.webp present?):', err);
        }
    }
};
