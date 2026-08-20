// One duel at a time per chat, tracked purely in memory — deliberately not
// persisted like shushes or reminders are. A duel is a 60-second countdown
// plus a shoot window, both of which live in this process's timers; writing
// one to disk would resurrect a duel on restart whose timers are long gone.
// A restart mid-duel just cancels it, which is the honest outcome.
//
// Shared between !duel (issues, accepts, runs the countdown) and !shoot
// (claims the winning shot), the same way lib/state.js is shared between a
// command and the filter that acts on it.
const duels = new Map();

// The winner picks how many seconds the loser sits out, up to this. Lives here
// rather than in either module that needs it, so the question the bot asks and
// the answer it accepts can't drift apart.
export const MAX_SENTENCE_SECONDS = 100;

// state: 'challenged' -> 'countdown' -> 'live' -> 'sentencing' -> resolved (entry deleted)
export function getDuel(chatJid) {
    return duels.get(chatJid);
}

export function startDuel(chatJid, challengerId, targetId) {
    // missedBy: whoever has fired and misfired. One shot each, so a name in
    // here can't fire again, and two names means neither of them hit.
    const duel = { state: 'challenged', challengerId, targetId, winnerId: null, missedBy: new Set(), timers: [] };
    duels.set(chatJid, duel);
    return duel;
}

// Timers are tracked on the duel so ending it can't leave a stray FIRE or
// no-show announcement to land in the chat after the duel is already over
export function trackTimer(duel, timer) {
    duel.timers.push(timer);
    return timer;
}

export function clearTimers(duel) {
    for (const timer of duel.timers) clearTimeout(timer);
    duel.timers = [];
}

export function endDuel(chatJid) {
    const duel = duels.get(chatJid);
    if (duel) clearTimers(duel);
    duels.delete(chatJid);
}

export function opponentOf(duel, participantId) {
    return participantId === duel.challengerId ? duel.targetId : duel.challengerId;
}

export function isParticipant(duel, participantId) {
    return participantId === duel.challengerId || participantId === duel.targetId;
}
