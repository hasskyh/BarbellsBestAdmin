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
// Adding a participant is the operation that needs this. By lid the server
// refuses it outright (a 400 wrapped in a 500); by phone-number jid it goes
// through, and it's the only thing that does — an invite link is no substitute,
// since WhatsApp won't let somebody an admin removed rejoin by link.
//
// Removals, promotes and demotes all take the lid and work, so use the phone
// number only where it's needed. And a caveat worth keeping: on 2026-08-20 the
// session was logged out within a second of an add on three occasions out of
// six — twice after a phone-number add, once after a lid one — each costing a
// QR re-pair. The reason WhatsApp gave was a stream conflict of type
// `device_removed`, with the device still listed on the phone. Whatever that
// is, it isn't the choice of jid form: half the adds of each form were
// harmless. Unresolved.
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
