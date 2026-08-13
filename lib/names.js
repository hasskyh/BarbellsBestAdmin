import fs from 'fs';
import { fromRoot } from './paths.js';

// Baileys hands back the sender's own self-set WhatsApp display name
// (pushName) on every message — captured here so admin-facing output (!ping,
// !state) can show something readable instead of a bare JID. Overwritten on
// every message rather than kept stable, so a rename just takes effect the
// next time they say anything.
const NAMES_FILE = fromRoot('data', 'names.json');

function loadNames() {
    try {
        return new Map(JSON.parse(fs.readFileSync(NAMES_FILE, 'utf-8')));
    } catch (err) {
        return new Map();
    }
}

export const names = loadNames();

function saveNames() {
    try {
        fs.writeFileSync(NAMES_FILE, JSON.stringify([...names], null, 2));
    } catch (err) {
        console.error('Failed to save names:', err);
    }
}

export function recordName(jid, pushName) {
    if (!jid || !pushName || names.get(jid) === pushName) return;
    names.set(jid, pushName);
    saveNames();
}

// Falls back to the bare number — still shorter than the full @lid/@s.whatsapp.net JID
export function displayName(jid) {
    return names.get(jid) || jid.split('@')[0];
}
