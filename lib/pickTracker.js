import fs from 'fs';
import { fromRoot } from './paths.js';

// Shared "shuffle bag" for every random pick that shouldn't repeat too soon
// — quips, pesters, and the reaction meme folders all go through this.
// Persisted so a restart doesn't just reshuffle everything back into play.
const TRACKER_FILE = fromRoot('data', 'pickTracker.json');

function loadUsedByPool() {
    try {
        const data = JSON.parse(fs.readFileSync(TRACKER_FILE, 'utf-8'));
        return new Map(Object.entries(data).map(([pool, used]) => [pool, new Set(used)]));
    } catch (err) {
        return new Map();
    }
}

const usedByPool = loadUsedByPool();

function saveUsedByPool() {
    try {
        const data = Object.fromEntries([...usedByPool].map(([pool, used]) => [pool, [...used]]));
        fs.writeFileSync(TRACKER_FILE, JSON.stringify(data, null, 2));
    } catch (err) {
        console.error('Failed to save pick tracker:', err);
    }
}

// Picks a random item from `items` that hasn't been picked yet for `poolName`
// since the pool last emptied out. Once every item in the pool has been
// picked at least once, it resets and the full set becomes available again.
// Items are tracked by their own value (quip/pester lines and meme filenames
// are already unique strings), so a pool whose source list changes over time
// just quietly drops any stale entries from the used set.
export function pickWithoutRepeat(poolName, items) {
    if (!items.length) return undefined;

    let used = usedByPool.get(poolName);
    if (!used) {
        used = new Set();
        usedByPool.set(poolName, used);
    }

    let available = items.filter((item) => !used.has(item));
    if (!available.length) {
        used.clear();
        available = items;
        console.log(`Pick tracker: "${poolName}" pool exhausted, resetting (${items.length} items)`);
    }

    const pick = available[Math.floor(Math.random() * available.length)];
    used.add(pick);
    saveUsedByPool();
    return pick;
}
