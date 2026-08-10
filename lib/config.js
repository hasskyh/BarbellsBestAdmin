import fs from 'fs';
import { fromRoot } from './paths.js';

// Per-command on/off switches, plus the known-members whitelist, all in one
// file. Edit config.json directly to toggle features — changes take effect
// on the next restart. Missing keys fall back to the defaults below, and the
// file is created automatically if it doesn't exist.
const CONFIG_FILE = fromRoot('config.json');
const DEFAULT_CONFIG = {
    linkFilter: true,
    keywordFilter: true,
    modme: true,
    unmod: true,
    laugh: true,
    coup: true,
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
    shhh: true,
    sume: true,
    burnitall: true,
    bannedWordsFilter: true,
    bannedWords: [],
    knownMembers: [],
    adminTier: []
};

// The array-valued entries above — excluded when !ping renders the rest of
// config.json as a flat list of ✅/❌ toggles
export const NON_TOGGLE_CONFIG_KEYS = new Set(['bannedWords', 'knownMembers', 'adminTier']);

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

// Tracks users who have sent a normal (non-flagged) message, kept as a Set
// at runtime for fast lookups but persisted back into config.json
export const knownMembers = new Set(config.knownMembers);

export function saveKnownMembers() {
    config.knownMembers = [...knownMembers];
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('Failed to save known members:', err);
    }
}

export const adminTier = new Set(config.adminTier);

export function saveAdminTier() {
    config.adminTier = [...adminTier];
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('Failed to save admin tier:', err);
    }
}
