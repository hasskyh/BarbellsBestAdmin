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

export async function searchWeb(query) {
    const startedAt = Date.now();
    const url = `https://serpapi.com/search?engine=google&num=3&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(serpApiKey())}`;
    const res = await fetch(url);
    const data = await res.json();
    const results = (data?.organic_results || []).slice(0, 3).map((r) => ({ title: r.title, link: r.link }));
    console.log(`Web search for "${query}" found ${results.length} results (${Date.now() - startedAt}ms)`);
    return results;
}

export async function searchWikipedia(query) {
    const startedAt = Date.now();
    const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=1&namespace=0&format=json`;
    const res = await fetch(url);
    const data = await res.json();
    const result = data?.[3]?.[0]; // top match's URL, or undefined
    console.log(`Wikipedia search for "${query}" ${result ? `found: ${result}` : 'found nothing'} (${Date.now() - startedAt}ms)`);
    return result;
}
