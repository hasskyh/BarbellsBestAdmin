import fs from 'fs';
import { fromRoot } from './paths.js';

// Mirrors lib/names.js, but for group subjects (there's no per-message field
// carrying this the way pushName does for a sender's own name — it only
// shows up on 'groups.upsert'/'groups.update', both wired up in index.js).
const GROUP_NAMES_FILE = fromRoot('data', 'groupNames.json');

function loadGroupNames() {
    try {
        return new Map(JSON.parse(fs.readFileSync(GROUP_NAMES_FILE, 'utf-8')));
    } catch (err) {
        return new Map();
    }
}

export const groupNames = loadGroupNames();

function saveGroupNames() {
    try {
        fs.writeFileSync(GROUP_NAMES_FILE, JSON.stringify([...groupNames], null, 2));
    } catch (err) {
        console.error('Failed to save group names:', err);
    }
}

export function recordGroupName(jid, subject) {
    if (!jid || !subject || groupNames.get(jid) === subject) return;
    groupNames.set(jid, subject);
    saveGroupNames();
}

// Falls back to the bare group ID (still shorter than the full @g.us JID)
export function displayGroupName(jid) {
    return groupNames.get(jid) || jid.split('@')[0];
}
