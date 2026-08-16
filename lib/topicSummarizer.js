import { config } from './config.js';
import { displayName } from './names.js';
import { nameTopic } from './ollama.js';
import { getBufferedMessages, getTrackedChatJids, pruneMessages } from './transcript.js';
import { appendSession } from './topics.js';

// Tunables — freely adjustable, nothing else depends on these exact values.
const SESSION_GAP_MS = 15 * 60_000; // inactivity gap that closes a session
const MIN_SESSION_MESSAGES = 3; // drop trivial 1-2 message exchanges as noise
const TICK_INTERVAL_MS = 10 * 60_000;

// Chronological walk, cutting a new run whenever the gap since the previous
// message exceeds SESSION_GAP_MS.
function segmentIntoSessions(messages) {
    const sessions = [];
    let current = [];

    for (const message of messages) {
        if (current.length && message.ts - current[current.length - 1].ts > SESSION_GAP_MS) {
            sessions.push(current);
            current = [];
        }
        current.push(message);
    }
    if (current.length) sessions.push(current);

    return sessions;
}

// Every run except the last is already closed by definition (a gap was
// just observed right after it) — the last one only counts once it's gone
// quiet for SESSION_GAP_MS relative to now, so an ongoing conversation
// never gets cut off mid-flow.
function closedSessions(sessions, now) {
    return sessions.filter((session, i) => {
        if (i < sessions.length - 1) return true;
        const tail = session[session.length - 1];
        return now - tail.ts > SESSION_GAP_MS;
    });
}

async function summarizeChat(chatJid) {
    const messages = getBufferedMessages(chatJid);
    if (!messages.length) return;

    const sessions = closedSessions(segmentIntoSessions(messages), Date.now());

    for (const session of sessions) {
        const participantIds = [...new Set(session.map((m) => m.authorId))];
        const endedAt = session[session.length - 1].ts;

        // Monologues and short exchanges aren't "discussions" — drop them
        // rather than force either bullet template onto something that
        // doesn't fit it
        if (session.length < MIN_SESSION_MESSAGES || participantIds.length < 2) {
            pruneMessages(chatJid, endedAt);
            continue;
        }

        let topic;
        try {
            topic = await nameTopic(session.map((m) => ({ authorName: displayName(m.authorId), body: m.body })));
        } catch (err) {
            console.error(`Topic summarizer: Ollama call failed for a session in ${chatJid}:`, err);
            continue; // leave unpruned — retry next tick
        }

        if (!topic) continue; // leave unpruned — retry next tick

        appendSession(chatJid, { topic, participantIds, startedAt: session[0].ts, endedAt });
        pruneMessages(chatJid, endedAt);
    }
}

async function tick() {
    try {
        if (config.summarise) {
            for (const chatJid of getTrackedChatJids()) {
                try {
                    await summarizeChat(chatJid);
                } catch (err) {
                    console.error(`Topic summarizer failed for ${chatJid}:`, err);
                }
            }
        }
    } catch (err) {
        // Belt-and-braces: without this, an error escaping the loop above
        // would skip the reschedule below and silently kill the feature for
        // the rest of the process's life.
        console.error('Topic summarizer tick failed:', err);
    } finally {
        setTimeout(tick, TICK_INTERVAL_MS);
    }
}

export function startTopicSummarizerLoop() {
    console.log('Topic summarizer loop started');
    tick();
}
