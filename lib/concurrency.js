// Runs fn over every item with at most `limit` in flight at once, instead of
// either a fully serial loop (slow) or an unbounded Promise.all (hammers
// WhatsApp with a burst of simultaneous requests). Returns results in the
// same order as items; a rejected fn() resolves to undefined rather than
// failing the whole batch.
export async function mapConcurrent(items, limit, fn) {
    const results = new Array(items.length);
    let nextIndex = 0;

    async function worker() {
        while (true) {
            const index = nextIndex++;
            if (index >= items.length) return;
            try {
                results[index] = await fn(items[index], index);
            } catch (err) {
                console.error('mapConcurrent: task failed:', err);
                results[index] = undefined;
            }
        }
    }

    const workerCount = Math.min(limit, items.length);
    await Promise.all(Array.from({ length: workerCount }, worker));
    return results;
}
