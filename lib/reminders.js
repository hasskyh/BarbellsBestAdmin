import fs from 'fs';
import { fromRoot } from './paths.js';
import { getSock } from './connection.js';
import { withChatContext } from './logger.js';

// Reminders persist to disk so they survive a restart. Anything still due
// gets rescheduled once the connection is ready; anything overdue fires
// right away.
const REMINDERS_FILE = fromRoot('data', 'reminders.json');
export const REMIND_UNIT_MS = {
    second: 1000, seconds: 1000, sec: 1000, secs: 1000, s: 1000,
    minute: 60000, minutes: 60000, min: 60000, mins: 60000, m: 60000,
    hour: 3600000, hours: 3600000, hr: 3600000, hrs: 3600000, h: 3600000,
    day: 86400000, days: 86400000, d: 86400000
};
const MAX_TIMEOUT_MS = 2 ** 31 - 1; // setTimeout's max safe delay (~24.8 days)
const MAX_LATE_MS = 100_000; // a reminder missed by more than this while the bot was off gets dropped, not fired late

function loadReminders() {
    try {
        const data = fs.readFileSync(REMINDERS_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (err) {
        return [];
    }
}

// A stable array reference — mutated in place (push/splice) rather than
// reassigned, so anything that imported it keeps seeing live contents.
export const reminders = loadReminders();

function saveReminders() {
    try {
        fs.writeFileSync(REMINDERS_FILE, JSON.stringify(reminders, null, 2));
    } catch (err) {
        console.error('Failed to save reminders:', err);
    }
}

export function addReminder(reminder) {
    reminders.push(reminder);
    saveReminders();
}

export function scheduleReminder(reminder) {
    const delayMs = reminder.dueAt - Date.now();

    // A reminder is only useful said close to on time. If the bot was off
    // when it should have fired and it's now more than MAX_LATE_MS overdue,
    // drop it silently rather than firing a stale one on reconnect.
    if (delayMs < -MAX_LATE_MS) {
        const index = reminders.findIndex((r) => r.id === reminder.id);
        if (index !== -1) reminders.splice(index, 1);
        saveReminders();
        console.log(`Reminder for ${reminder.authorId} dropped — missed by ${-delayMs}ms while the bot was off: "${reminder.message}"`);
        return;
    }

    // setTimeout overflows silently for delays beyond ~24.8 days — chain
    // shorter waits instead of scheduling the full delay in one go
    if (delayMs > MAX_TIMEOUT_MS) {
        setTimeout(() => scheduleReminder(reminder), MAX_TIMEOUT_MS);
        return;
    }

    // Bound to the reminder's own chat, since this fires long after the
    // message that set it — otherwise these lines would be the one bit of
    // per-chat activity !log couldn't attribute
    setTimeout(() => withChatContext(reminder.chatId, async () => {
        const overdueMs = Date.now() - reminder.dueAt;
        try {
            const sock = getSock();
            await sock.sendMessage(reminder.chatId, {
                text: `Reminder for @${reminder.authorId.split('@')[0]}: ${reminder.message}`,
                mentions: [reminder.authorId]
            });
            console.log(`Reminder fired for ${reminder.authorId} (${overdueMs}ms after due): "${reminder.message}"`);
        } catch (err) {
            console.error('Failed to send reminder:', err);
        } finally {
            const index = reminders.findIndex((r) => r.id === reminder.id);
            if (index !== -1) reminders.splice(index, 1);
            saveReminders();
        }
    }), Math.max(delayMs, 0));
}
