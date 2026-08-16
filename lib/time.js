export function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// A short, randomized pause used before most bot actions so they don't fire
// instantly one after another — makes automated sequences read a little less
// robotic in the chat.
export function humanDelay() {
    return sleep(Math.random() * 1000 + 1000);
}

export function formatDuration(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (seconds || !parts.length) parts.push(`${seconds}s`);
    return parts.join(' ');
}
