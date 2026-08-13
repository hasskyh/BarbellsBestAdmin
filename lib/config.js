import fs from 'fs';
import { fromRoot } from './paths.js';

// Per-command on/off switches, plus the known-members whitelist, all in one
// file. Edit config.json directly to toggle features — changes take effect
// on the next restart. Missing keys fall back to the defaults below, and the
// file is created automatically if it doesn't exist.
const CONFIG_FILE = fromRoot('data', 'config.json');
const DEFAULT_CONFIG = {
    linkFilter: true,
    keywordFilter: true,
    adminme: true,
    unadmin: true,
    laugh: true,
    livGreet: true,
    gifFallback: true,
    kys: true,
    ping: true,
    remindme: true,
    wiki: true,
    delete: true,
    help: true,
    search: true,
    downvote: true,
    liv: true,
    pester: true,
    shhh: true,
    sume: true,
    burnitall: true,
    log: true,
    state: true,
    spellCheck: true,
    grammarCheck: true,
    spellCheckReactions: true,
    allow: true,
    skynet: true,
    bannedWordsFilter: true,
    bannedWords: [],
    knownMembers: [],
    superuserTier: [],
    allowedWords: []
};

// The array-valued entries above — excluded when !ping renders the rest of
// config.json as a flat list of ✅/❌ toggles
export const NON_TOGGLE_CONFIG_KEYS = new Set(['bannedWords', 'knownMembers', 'superuserTier', 'allowedWords']);

function loadConfig() {
    try {
        const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
        return { ...DEFAULT_CONFIG, ...JSON.parse(data) };
    } catch (err) {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2));
        return DEFAULT_CONFIG;
    }
}

export const config = loadConfig();

// Writes the current in-memory config (including command toggles, the
// known-members whitelist, and the superuser tier — whichever of those
// callers have mutated in place) back to config.json.
export function saveConfig() {
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('Failed to save config:', err);
    }
}

// Tracks users who have sent a normal (non-flagged) message, kept as a Set
// at runtime for fast lookups but persisted back into config.json
export const knownMembers = new Set(config.knownMembers);

export function saveKnownMembers() {
    config.knownMembers = [...knownMembers];
    saveConfig();
}

export const superuserTier = new Set(config.superuserTier);

export function saveSuperuserTier() {
    config.superuserTier = [...superuserTier];
    saveConfig();
}

// Words !allow has whitelisted out of spell-check flagging (slang/references
// nspell's dictionary will never know about) — see filters/spellCheckFilter.js
export const allowedWords = new Set(config.allowedWords);

export function allowWord(word) {
    allowedWords.add(word.toLowerCase());
    config.allowedWords = [...allowedWords];
    saveConfig();
}
