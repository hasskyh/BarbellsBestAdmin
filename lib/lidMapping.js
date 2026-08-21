import fs from 'fs';
import { fromRoot } from './paths.js';

// A lid <-> phone-number record for the anonymous <id>@lid identities these
// groups address everyone by. Baileys 6.7.x has no resolver, but it hands the
// pairing over in two places — group metadata (participant.jid, from the
// participant node's phone_number attribute) and incoming message keys
// (key.participantAlt, key.participantPn on 6.7.x) — and both are harvested
// here. Persisted because nothing
// can be looked up on demand: a lid is only ever learned in passing.
//
// DO NOT feed a phone-number jid to a participant operation in a lid-addressed
// group. It reads as plausible (adding somebody is morally "invite this phone
// number", and by lid the add just fails with a 500) but WhatsApp treats the
// mismatch as a protocol violation and terminates the whole session: on
// 2026-08-20 a 401 logout landed 26ms after one such add, and 655ms after
// another, each costing a QR re-pair. Removals, adds, promotes and community
// calls all take the lid. What's left here is a readable record of who's who —
// for logs, for !state, and for anything that genuinely needs a phone number
// outside a group context.
const MAPPING_FILE = fromRoot('data', 'lidMapping.json');

function loadMapping() {
    try {
        return new Map(JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf-8')));
    } catch (err) {
        return new Map();
    }
}

const lidToPhone = loadMapping();

function saveMapping() {
    try {
        fs.writeFileSync(MAPPING_FILE, JSON.stringify([...lidToPhone], null, 2));
    } catch (err) {
        console.error('Failed to save the lid mapping:', err);
    }
}

// Both halves are checked rather than trusted: callers pass whatever a message
// or metadata node happened to carry, which is often one form twice over, or
// undefined.
export function recordLidMapping(lid, phoneJid) {
    if (!lid?.endsWith('@lid') || !phoneJid?.endsWith('@s.whatsapp.net')) return false;
    if (lidToPhone.get(lid) === phoneJid) return false;

    lidToPhone.set(lid, phoneJid);
    saveMapping();
    return true;
}

// Records several at once (a group's participant list) with a single write
export function recordLidMappings(pairs) {
    let learned = 0;
    for (const [lid, phoneJid] of pairs) {
        if (!lid?.endsWith('@lid') || !phoneJid?.endsWith('@s.whatsapp.net')) continue;
        if (lidToPhone.get(lid) === phoneJid) continue;
        lidToPhone.set(lid, phoneJid);
        learned++;
    }
    if (learned) saveMapping();
    return learned;
}

// The phone-number jid for a lid, or undefined if it was never seen. Anything
// that isn't a lid is handed straight back, so callers can pass a jid of either
// form without checking first.
export function phoneJidFor(jid) {
    if (!jid) return undefined;
    if (!jid.endsWith('@lid')) return jid;
    return lidToPhone.get(jid);
}

export function mappingSize() {
    return lidToPhone.size;
}
