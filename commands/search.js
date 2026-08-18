import { searchWeb, escapeTrailingPunctuation } from '../lib/webSearch.js';
import { reply } from '../lib/wa.js';

export default {
    name: 'search',
    scope: 'group',
    configKey: 'search',
    match(body, firstWord) {
        return firstWord === '!search';
    },
    async handler(ctx) {
        const { sock, msg, body, firstWord } = ctx;
        const query = body.slice(firstWord.length).trim();
        if (!query) {
            await reply(sock, msg, 'Usage: !search <search term>');
            return;
        }

        try {
            const results = await searchWeb(query);
            if (results.length) {
                // The matched text is the useful part; the title is only a
                // stand-in for the result types Google returns no snippet for
                const lines = results.map((r, i) => `${i + 1}. ${r.snippet || r.title}\n${escapeTrailingPunctuation(r.link)}`);
                await reply(sock, msg, lines.join('\n\n'));
            } else {
                await reply(sock, msg, `No results found for "${query}".`);
            }
        } catch (err) {
            console.error('!search failed, falling back to a plain link:', err);
            await reply(sock, msg, escapeTrailingPunctuation(`https://www.google.com/search?q=${encodeURIComponent(query)}`));
        }
    }
};
