import { searchGiphy, isGifRateLimited, recordGifUsage, gifHourlyUsage } from '../lib/giphy.js';
import { reply, getQuotedStub } from '../lib/wa.js';

// The catch-all fallback: index.js only runs this once nothing else matched,
// so match() just needs to recognize "this looks like a command at all" —
// the actual "is this some other known command" exclusion is implicit in
// dispatch order, not a hardcoded list here.
export default {
    name: 'gif',
    scope: 'group',
    configKey: 'gifFallback',
    match(body) {
        return body.startsWith('!');
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, body, botJid } = ctx;
        const query = body.slice(1).trim();
        if (!query) return;

        if (isGifRateLimited(authorId)) {
            const { used, budget } = gifHourlyUsage();
            console.log(`Gif fallback: ${authorId} hit the rate limit for query "${query}" (${used}/${budget} used this hour)`);
            await reply(sock, msg, "You've hit your gif limit for now (shared hourly budget running low), try again later.");
            return;
        }

        recordGifUsage(authorId);
        try {
            const gifUrl = await searchGiphy(query);
            if (!gifUrl) {
                await reply(sock, msg, `No gifs found for "${query}".`);
                return;
            }

            const fetchStart = Date.now();
            const res = await fetch(gifUrl);
            const buffer = Buffer.from(await res.arrayBuffer());
            const fetchMs = Date.now() - fetchStart;

            const sendStart = Date.now();
            // If the command itself was sent as a reply, quote the same
            // original message rather than the !<query> command message
            const quoted = getQuotedStub(msg, botJid) || msg;
            await sock.sendMessage(jid, { video: buffer, gifPlayback: true }, { quoted });
            console.log(`Gif fallback timing for "${query}": fetch ${fetchMs}ms, send ${Date.now() - sendStart}ms`);
        } catch (err) {
            console.error('GIF fallback failed:', err);
        }
    }
};
