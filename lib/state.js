import fs from 'fs';
import { fromRoot } from './paths.js';

// Small bits of cross-cutting runtime state shared between a command and the
// filter that acts on it (e.g. !laugh toggles funny mode, funnyReact.js reads
// it; !shhh/!speak set shush state, shushEnforcement.js reads it). Persisted
// to disk so a restart doesn't wipe an active !shhh/!liv/!pester/!laugh —
// callers mutate the exported Map/Set directly, then call saveRuntimeState(),
// same pattern as knownMembers/superuserTier in lib/config.js.
const STATE_FILE = fromRoot('state.json');

function loadState() {
    try {
        const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
        return {
            shushedChats: data.shushedChats || [],
            funnyMode: data.funnyMode || false,
            livQueues: data.livQueues || [],
            activePesters: data.activePesters || [],
            bamboozleState: data.bamboozleState || []
        };
    } catch (err) {
        return { shushedChats: [], funnyMode: false, livQueues: [], activePesters: [], bamboozleState: [] };
    }
}

const initial = loadState();

// chatKey -> { budget, initiatorId }
export const shushedChats = new Map(initial.shushedChats);

// "${chatJid}:${targetId}" -> FIFO array of pending !liv sentences for that
// person. Each message they send afterward has a small chance of popping the
// front of the queue and firing — !liv pushes, !unliv clears the whole thing.
export const livQueues = new Map(initial.livQueues);

// Set of "${chatJid}:${targetId}" currently being pestered. Unlike !liv this
// never drains on its own — !pester turns it on, !unpester is the only way
// off.
export const activePesters = new Set(initial.activePesters);

// "${chatJid}:${authorId}" -> { isAdmin, nextToggleAt }. Pre-bound via
// BAMBOOZLE_IDS in .env (see filters/bamboozle.js) rather than a command —
// checked reactively whenever that person sends a message, same trigger
// point as livGreet, just gated on a rolling time window instead of a flat
// per-message chance.
export const bamboozleState = new Map(initial.bamboozleState);

let funnyMode = initial.funnyMode;

export function saveRuntimeState() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify({
            shushedChats: [...shushedChats],
            funnyMode,
            livQueues: [...livQueues],
            activePesters: [...activePesters],
            bamboozleState: [...bamboozleState]
        }, null, 2));
    } catch (err) {
        console.error('Failed to save runtime state:', err);
    }
}

export function isFunnyMode() {
    return funnyMode;
}
export function toggleFunnyMode() {
    funnyMode = !funnyMode;
    saveRuntimeState();
    return funnyMode;
}
