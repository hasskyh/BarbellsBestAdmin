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

// Spelled-out "10 minutes" / "1 hour 5 minutes" — for prose (e.g. !summarise
// bullets), where formatDuration's compact "10m" style reads like a log line
export function formatSpokenDuration(ms) {
    const minutes = Math.max(1, Math.round(ms / 60000));
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;

    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    const hoursPart = `${hours} hour${hours === 1 ? '' : 's'}`;
    return remainder ? `${hoursPart} ${remainder} minute${remainder === 1 ? '' : 's'}` : hoursPart;
}
