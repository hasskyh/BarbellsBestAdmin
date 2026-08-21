import fs from 'fs';
import { fromRoot } from './paths.js';

// Small bits of cross-cutting runtime state shared between a command and the
// filter that acts on it (e.g. !laugh toggles funny mode, funnyReact.js reads
// it; !shhh/!speak set shush state, shushEnforcement.js reads it). Persisted
// to disk so a restart doesn't wipe an active !shhh/!liv/!pester/!laugh —
// callers mutate the exported Map/Set directly, then call saveRuntimeState(),
// same pattern as knownMembers/superuserTier in lib/config.js.
const STATE_FILE = fromRoot('data', 'state.json');

function loadState() {
    try {
        const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
        return {
            shushedChats: data.shushedChats || [],
            shushedUsers: data.shushedUsers || [],
            funnyMode: data.funnyMode || false,
            livQueues: data.livQueues || [],
            activePesters: data.activePesters || []
        };
    } catch (err) {
        return { shushedChats: [], shushedUsers: [], funnyMode: false, livQueues: [], activePesters: [] };
    }
}

const initial = loadState();

// chatKey -> { budget, initiatorId }
export const shushedChats = new Map(initial.shushedChats);

// "${chatJid}:${targetId}" -> { budget, initiatorId } for a !shhh sent as a
// reply, or { until, initiatorId } for a duel loser's timed silence. Both mean
// "delete this person's messages"; they differ only in what ends it — a
// countdown of messages, or the clock. An absolute timestamp rather than a
// duration, so a timed one survives a restart with the right time left on it.
// Separate from shushedChats above rather than sharing it under a compound
// key, so the two can't collide and !speak can lift either (or both) without
// unpicking key shapes.
export const shushedUsers = new Map(initial.shushedUsers);

// "${chatJid}:${targetId}" -> FIFO array of pending !liv sentences for that
// person. Each message they send afterward has a small chance of popping the
// front of the queue and firing — !liv pushes, !unliv clears the whole thing.
export const livQueues = new Map(initial.livQueues);

// Set of "${chatJid}:${targetId}" currently being pestered. Unlike !liv this
// never drains on its own — !pester turns it on, !unpester is the only way
// off.
export const activePesters = new Set(initial.activePesters);

let funnyMode = initial.funnyMode;

export function saveRuntimeState() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify({
            shushedChats: [...shushedChats],
            shushedUsers: [...shushedUsers],
            funnyMode,
            livQueues: [...livQueues],
            activePesters: [...activePesters]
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
