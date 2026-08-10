import { addReminder, scheduleReminder, REMIND_UNIT_MS } from '../lib/reminders.js';
import { reply } from '../lib/wa.js';

export default {
    name: 'remindme',
    scope: 'group',
    configKey: 'remindme',
    match(body, firstWord) {
        return firstWord === '!remindme';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, body, firstWord } = ctx;
        const rest = body.slice(firstWord.length).trim();
        const match = rest.match(/^(\d+(?:\.\d+)?)\s+(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b\s*(.*)$/i);

        if (!match) {
            await reply(sock, msg, 'Usage: !remindme <number> <seconds/minutes/hours/days> [message]');
            return;
        }

        const amount = parseFloat(match[1]);
        const unit = match[2].toLowerCase();
        const reminderText = match[3].trim() || 'Reminder!';
        const durationMs = amount * REMIND_UNIT_MS[unit];

        if (!Number.isFinite(durationMs) || durationMs <= 0) {
            await reply(sock, msg, 'Usage: !remindme <number> <seconds/minutes/hours/days> [message]');
            return;
        }

        const reminder = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            chatId: jid,
            authorId,
            dueAt: Date.now() + durationMs,
            message: reminderText
        };

        addReminder(reminder);
        scheduleReminder(reminder);

        console.log(`!remindme: scheduled for ${authorId} in ${durationMs}ms (due ${new Date(reminder.dueAt).toISOString()}), message: "${reminderText}"`);
        await reply(sock, msg, `I'll remind you in ${amount} ${unit}.`);
    }
};
