import fs from 'fs';
import { fromRoot } from './paths.js';
import { config, NON_TOGGLE_CONFIG_KEYS } from './config.js';
import { formatDuration } from './time.js';

const LOG_TAIL_LINES = 8;

// Read lazily rather than cached at module load — see the note in giphy.js
// about env vars and ESM module-evaluation order.
export function bamboozleIds() {
    return (process.env.BAMBOOZLE_IDS || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
}

function recentLogTail() {
    try {
        const lines = fs.readFileSync(fromRoot('bot.log'), 'utf-8').trim().split('\n');
        return lines.slice(-LOG_TAIL_LINES).join('\n');
    } catch (err) {
        return '(log unavailable)';
    }
}

// Reads like genuine diagnostic output — same [timestamp] [LEVEL] shape as
// lib/logger.js — ending on a fabricated line naming the target, so it looks
// like their own client is what's desyncing the bot rather than anything
// intentional.
export function buildBamboozleDm(targetId) {
    const uptimeSec = Math.floor(process.uptime());
    const timestamp = new Date().toISOString();
    const configLines = Object.entries(config)
        .filter(([key]) => !NON_TOGGLE_CONFIG_KEYS.has(key))
        .map(([key, value]) => `${value ? '✅' : '❌'} ${key}`)
        .join('\n');

    return [
        `[${timestamp}] [DEBUG] Uptime: ${formatDuration(uptimeSec * 1000)}`,
        `[${timestamp}] [DEBUG] Config:`,
        configLines,
        `[${timestamp}] [DEBUG] Recent log:`,
        recentLogTail(),
        `[${timestamp}] [ERROR] Group role cache desync detected for participant ${targetId} — client-side permission state may flap until this resolves`
    ].join('\n');
}
