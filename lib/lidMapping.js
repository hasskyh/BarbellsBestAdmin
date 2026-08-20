import fs from 'fs';
import { fromRoot } from './paths.js';

// Everyone in these groups is addressed by an anonymous lid (<id>@lid) rather
// than their phone number, and WhatsApp accepts a lid for some operations but
// not others: removing a participant by lid works, adding one back by lid
// answers 500, and so does removing one from a community's parent group.
// Adding somebody is really "invite this phone number", and a lid deliberately
// doesn't reveal one — so those calls need the @s.whatsapp.net form.
//
// Baileys 6.7.x has no lid/pn resolver, but it hands the pairing over in two
// places: group metadata (participant.jid, from the participant node's
// phone_number attribute) and incoming message keys (key.participantPn).
// Both are harvested here. Persisted so a restart doesn't start blind, since
// nothing can be looked up on demand — a lid is only ever learned in passing.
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
