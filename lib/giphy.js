import { isSuperuserTier } from './permissions.js';

// Read lazily (not cached at module load) since env vars are loaded by
// lib/env.js at startup, and module-evaluation order across the import graph
// shouldn't be relied on to happen after that. Get a free key at
// https://developers.giphy.com
function giphyApiKey() {
    return process.env.GIPHY_API_KEY || '';
}

export async function searchGiphy(query) {
    const startedAt = Date.now();
    const url = `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyApiKey())}&q=${encodeURIComponent(query)}&limit=10&rating=pg-13`;
    const res = await fetch(url);
    const data = await res.json();
    const results = data?.data;
    const tookMs = Date.now() - startedAt;

    if (!results || !results.length) {
        console.log(`Giphy search for "${query}" found 0 results (${tookMs}ms)`);
        return undefined;
    }

    const pickIndex = Math.floor(Math.random() * results.length);
    console.log(`Giphy search for "${query}" found ${results.length} results, picked index ${pickIndex} (${tookMs}ms)`);
    // WhatsApp's "gifs" are actually looping MP4 videos under the hood, not
    // real animated .gif files — sending the raw .gif URL renders as a
    // static image. images.original.mp4 is the same content as an actual video.
    return results[pickIndex]?.images?.original?.mp4;
}

// Giphy's free tier caps us at 100 requests/hour, shared across everyone.
// Rather than a flat per-person limit, each person's individual allowance
// shrinks in tiers as the shared hourly budget depletes, so no single person
// can burn through the whole thing and lock everyone else out.
const GIF_HOURLY_BUDGET = 100;
const GIF_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const GIF_TIERS = [
    { upTo: 100, limit: 1},
    { upTo: 50, limit: 50 },
    { upTo: 75, limit: 25 },
    { upTo: 87, limit: 12 },
    { upTo: 93, limit: 6 },
    { upTo: 100, limit: 3 }
];

let gifWindowStart = Date.now();
let gifHourlyCount = 0;
const gifPersonalCounts = new Map(); // authorId -> count this window

function resetGifWindowIfExpired() {
    if (Date.now() - gifWindowStart >= GIF_WINDOW_MS) {
        gifWindowStart = Date.now();
        gifHourlyCount = 0;
        gifPersonalCounts.clear();
        console.log('Gif hourly budget window reset');
    }
}

function currentGifTierLimit() {
    for (const tier of GIF_TIERS) {
        if (gifHourlyCount < tier.upTo) return tier.limit;
    }
    return 0;
}

export function isGifRateLimited(authorId) {
    resetGifWindowIfExpired();

    // Hard ceiling — once Giphy's actual hourly budget is gone, this blocks
    // everyone, including the owner
    if (gifHourlyCount >= GIF_HOURLY_BUDGET) return true;

    if (isSuperuserTier(authorId)) return false;

    const personalCount = gifPersonalCounts.get(authorId) || 0;
    return personalCount >= currentGifTierLimit();
}

// Called once we've actually decided to spend a Giphy API call
export function recordGifUsage(authorId) {
    gifHourlyCount++;
    gifPersonalCounts.set(authorId, (gifPersonalCounts.get(authorId) || 0) + 1);
    console.log(`Gif budget used: ${gifHourlyCount}/${GIF_HOURLY_BUDGET} this hour (current per-person tier limit: ${currentGifTierLimit()})`);
}

export function gifHourlyUsage() {
    return { used: gifHourlyCount, budget: GIF_HOURLY_BUDGET };
}
