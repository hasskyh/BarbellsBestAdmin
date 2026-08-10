import fs from 'fs';

// Loads secrets from .env (gitignored, never committed) into process.env,
// so API keys don't have to live directly in source. Existing environment
// variables always take priority. Missing .env is fine — it just means
// those keys are unset until you create one.
export function loadEnvFile(filePath) {
    let content;
    try {
        content = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
        return;
    }

    for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const eqIndex = trimmed.indexOf('=');
        if (eqIndex === -1) continue;

        const key = trimmed.slice(0, eqIndex).trim();
        const value = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
        if (!(key in process.env)) process.env[key] = value;
    }
}
