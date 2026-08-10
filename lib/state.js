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
