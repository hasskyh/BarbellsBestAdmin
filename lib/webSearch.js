// Read lazily rather than cached at module load — see the note in
// giphy.js about env vars and ESM module-evaluation order.
function serpApiKey() {
    return process.env.SERPAPI_KEY || ''; // get a free key at https://serpapi.com/manage-api-key
}

// WhatsApp's link auto-detection treats trailing punctuation as sentence-
// ending and excludes it from the tappable link, silently truncating URLs
// like ".../Airplane!" down to ".../Airplane". Percent-encoding just that
// trailing punctuation keeps the link intact without changing where it points.
export function escapeTrailingPunctuation(url) {
    return url.replace(/[!?.,;:)]+$/, (match) =>
        [...match].map((c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).join('')
    );
}

const SNIPPET_MAX_CHARS = 160;

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, entity) => {
        const lower = entity.toLowerCase();
        if (lower.startsWith('#x') || lower.startsWith('#')) {
            const code = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : Number(lower.slice(1));
            return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
        }
        return NAMED_ENTITIES[lower] ?? match;
    });
}

// Wikipedia wraps the words a search matched in <span class="searchmatch">,
// and WhatsApp's own bold marker is *…* — so those become bold and every
// other tag is dropped. Long snippets are cut at a word boundary (three
// stacked ones otherwise read as a wall of text), and if that cut lands
// inside a bold run the run is closed again so no stray * is left showing.
export function formatSnippet(html) {
    if (!html) return '';

    const text = decodeEntities(
        String(html)
            .replace(/<span class="searchmatch">(.*?)<\/span>/gi, '*$1*')
            .replace(/<[^>]*>/g, '')
    ).replace(/\s+/g, ' ').trim();

    if (text.length <= SNIPPET_MAX_CHARS) return text;

    const cut = text.slice(0, SNIPPET_MAX_CHARS);
    const lastSpace = cut.lastIndexOf(' ');
    const trimmed = (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
    const closed = (trimmed.match(/\*/g) || []).length % 2 ? `${trimmed}*` : trimmed;
    return `${closed}…`;
}

// Google's snippets arrive as plain text with the matched terms listed
// separately, so the emphasis Wikipedia bakes into its markup has to be
// applied here instead. Longest term first, so a short one can't chop up a
// longer match that contains it.
function boldHighlights(snippet, words) {
    if (!snippet || !words?.length) return snippet;

    const pattern = [...words]
        .sort((a, b) => b.length - a.length)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|');
    return snippet.replace(new RegExp(`(${pattern})`, 'gi'), '*$1*');
}

export async function searchWeb(query) {
    const startedAt = Date.now();
    const url = `https://serpapi.com/search?engine=google&num=3&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(serpApiKey())}`;
    const res = await fetch(url);
    const data = await res.json();
    // snippet is the text Google matched on; some result types (video, news,
    // knowledge panels) carry none, so callers fall back to the title
    const results = (data?.organic_results || []).slice(0, 3).map((r) => ({
        title: r.title,
        link: r.link,
        snippet: formatSnippet(boldHighlights(r.snippet, r.snippet_highlighted_words))
    }));
    console.log(`Web search for "${query}" found ${results.length} results (${Date.now() - startedAt}ms)`);
    return results;
}

// list=search rather than opensearch: opensearch answers with nothing but
// titles and urls, so there's no matched text to show. The trade-off is
// ranking — opensearch matches on title, list=search on full-text relevance,
// so the top hit for a given query isn't always the same page.
export async function searchWikipedia(query) {
    const startedAt = Date.now();
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=1&srprop=snippet&format=json`;
    const res = await fetch(url);
    const data = await res.json();

    const top = data?.query?.search?.[0];
    if (!top) {
        console.log(`Wikipedia search for "${query}" found nothing (${Date.now() - startedAt}ms)`);
        return undefined;
    }

    // This endpoint returns titles, not urls — /wiki/<title> is the canonical
    // article path, with spaces as underscores
    const result = {
        title: top.title,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(top.title.replace(/ /g, '_'))}`,
        snippet: formatSnippet(top.snippet)
    };
    console.log(`Wikipedia search for "${query}" found: ${result.title} (${Date.now() - startedAt}ms)`);
    return result;
}
