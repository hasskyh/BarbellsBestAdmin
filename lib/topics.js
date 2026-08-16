import fs from 'fs';
import { fromRoot } from './paths.js';

// Derived per-chat "topics discussed today" list, built up by
// lib/topicSummarizer.js and read by commands/summarise.js. Stores
// structured facts (not a pre-rendered sentence) so a future wording tweak
// doesn't leave already-stored bullets stuck in a stale format — rendering
// happens at read time in commands/summarise.js.
const TOPICS_FILE = fromRoot('data', 'topics.json');

function loadTopics() {
    try {
        return JSON.parse(fs.readFileSync(TOPICS_FILE, 'utf-8'));
    } catch (err) {
        return {};
    }
}

// chatJid -> { date: 'YYYY-MM-DD', sessions: [{ topic, participantIds, startedAt, endedAt }] }
const topicsByChat = loadTopics();

function saveTopics() {
    try {
        fs.writeFileSync(TOPICS_FILE, JSON.stringify(topicsByChat, null, 2));
    } catch (err) {
        console.error('Failed to save topics:', err);
    }
}

function todayDateString() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
}

// The only place that checks whether a chat's stored list has rolled over
// into a new day — both the background summarizer (writer) and !summarise
// (reader) go through this, so they can't disagree about "today" mid-tick
// or mid-request. Note: since only the current day is ever kept, a session
// spanning midnight lands in whichever day it's actually stored on (always
// after it closes, so always "today" by then) rather than strictly the day
// its first message was sent — a rare, cosmetic edge case not worth a
// multi-day storage structure to fix.
export function getTodaysSessions(chatJid) {
    const today = todayDateString();
    const entry = topicsByChat[chatJid];

    if (!entry || entry.date !== today) {
        topicsByChat[chatJid] = { date: today, sessions: [] };
        saveTopics();
    }

    return topicsByChat[chatJid].sessions;
}

export function appendSession(chatJid, session) {
    getTodaysSessions(chatJid).push(session);
    saveTopics();
}
