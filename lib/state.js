// Small bits of cross-cutting runtime state shared between a command and the
// filter that acts on it (e.g. !laugh toggles funny mode, funnyReact.js reads
// it; !shhh/!speak set shush state, shushEnforcement.js reads it). Kept here
// rather than duplicated/threaded through ctx.

// chatKey -> { budget, initiatorId }
export const shushedChats = new Map();

let funnyMode = false;
export function isFunnyMode() {
    return funnyMode;
}
export function toggleFunnyMode() {
    funnyMode = !funnyMode;
    return funnyMode;
}

// "${chatJid}:${targetId}" -> FIFO array of pending !liv sentences for that
// person. Each message they send afterward has a small chance of popping the
// front of the queue and firing — !liv pushes, !unliv clears the whole thing.
export const livQueues = new Map();

// Set of "${chatJid}:${targetId}" currently being pestered. Unlike !liv this
// never drains on its own — !pester turns it on, !unpester is the only way
// off.
export const activePesters = new Set();
