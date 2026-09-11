import { searchWikipedia, escapeTrailingPunctuation } from '../lib/webSearch.js';
import { reply } from '../lib/wa.js';

export default {
    name: 'wiki',
    scope: 'group',
    configKey: 'wiki',
    match(body, firstWord) {
        return firstWord === '!wiki';
    },
    async handler(ctx) {
        const { sock, msg, body, firstWord } = ctx;
        const query = body.slice(firstWord.length).trim();
        if (!query) {
            await reply(sock, msg, 'Usage: !wiki <search term>');
            return;
        }

        try {
            const result = await searchWikipedia(query);
            if (result) {
                const link = escapeTrailingPunctuation(result.url);
                await reply(sock, msg, result.snippet ? `${result.snippet}\n${link}` : link);
            } else {
                await reply(sock, msg, `No Wikipedia results found for "${query}".`);
            }
        } catch (err) {
            console.error('Wiki search failed:', err);
        }
    }
};
