import fs from 'fs';
import { toNumber } from 'baileys';
import { fromRoot } from './paths.js';
import { getAuthorId, getChatJid, getMessageText, isGroupJid } from './wa.js';

// Raw per-chat message buffer feeding lib/topicSummarizer.js — deliberately
// separate from lib/messageStore.js (which only keeps { key, authorId },
// capped at 50, for !burnitall) since the summarizer needs the actual text
// and timestamp, and needs to keep everything back to the start of the
// current still-open conversation, not a flat recent-N cap.
const TRANSCRIPT_FILE = fromRoot('data', 'transcript.json');

function loadTranscript() {
    try {
        return JSON.parse(fs.readFileSync(TRANSCRIPT_FILE, 'utf-8'));
    } catch (err) {
        return {};
    }
}

// chatJid -> [{ ts, authorId, body }]
const transcriptByChat = loadTranscript();

function saveTranscript() {
    try {
        fs.writeFileSync(TRANSCRIPT_FILE, JSON.stringify(transcriptByChat, null, 2));
    } catch (err) {
        console.error('Failed to save transcript:', err);
    }
}

// Called from index.js after the fromMe check, so the bot's own messages
// are excluded for free — !summarise should only ever look at what other
// people said.
export function recordTranscriptMessage(msg) {
    const chatJid = getChatJid(msg);
    if (!isGroupJid(chatJid)) return;

    const body = getMessageText(msg);
    if (!body) return;

    if (!transcriptByChat[chatJid]) transcriptByChat[chatJid] = [];
    transcriptByChat[chatJid].push({ ts: toNumber(msg.messageTimestamp) * 1000, authorId: getAuthorId(msg), body });
    saveTranscript();
}

export function getBufferedMessages(chatJid) {
    return transcriptByChat[chatJid] || [];
}

// Every chat the summarizer needs to check this tick
export function getTrackedChatJids() {
    return Object.keys(transcriptByChat);
}

// Drops every buffered message with ts <= uptoTs — called once a session's
// messages have been named and stored, leaving the still-open tail (if any)
// in place for future ticks.
export function pruneMessages(chatJid, uptoTs) {
    const messages = transcriptByChat[chatJid];
    if (!messages) return;

    transcriptByChat[chatJid] = messages.filter((m) => m.ts > uptoTs);
    saveTranscript();
}
