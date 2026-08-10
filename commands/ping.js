import { config, NON_TOGGLE_CONFIG_KEYS, knownMembers } from '../lib/config.js';
import { isSuperuserTier } from '../lib/permissions.js';
import { isFunnyMode } from '../lib/state.js';
import { reminders } from '../lib/reminders.js';
import { formatDuration } from '../lib/time.js';
import { reply, isGroupJid } from '../lib/wa.js';

export default {
    name: 'ping',
    scope: 'any', // works in both group and private chats
    configKey: 'ping',
    match(body) {
        return body === '!ping';
    },
    async handler(ctx) {
        const { sock, msg, authorId, jid } = ctx;

        const uptimeSec = Math.floor(process.uptime());
        const hours = Math.floor(uptimeSec / 3600);
        const minutes = Math.floor((uptimeSec % 3600) / 60);
        const seconds = uptimeSec % 60;

        if (!isSuperuserTier(authorId)) {
            await reply(sock, msg, `Uptime: ${hours}h ${minutes}m ${seconds}s`)
            return;
        }

        const configLines = Object.entries(config)
            .filter(([key]) => !NON_TOGGLE_CONFIG_KEYS.has(key))
            .map(([key, value]) => `${value ? '✅' : '❌'} ${key}`)
            .join('\n');

        // In a group, only show that group's own reminders; in a 1:1 chat
        // with the bot, show everything across every chat
        const relevantReminders = isGroupJid(jid)
            ? reminders.filter((r) => r.chatId === jid)
            : reminders;

        const reminderLines = relevantReminders.length
            ? relevantReminders
                .map((r) => {
                    const remainingMs = r.dueAt - Date.now();
                    const remaining = remainingMs <= 0
                        ? 'overdue'
                        : `in ${formatDuration(remainingMs)}`;
                    return `- ${remaining}: "${r.message}" (for @${r.authorId.split('@')[0]})`;
                })
                .join('\n')
            : 'none';

        const statusMessage = [
            `Uptime: ${hours}h ${minutes}m ${seconds}s`,
            `Known members whitelisted: ${knownMembers.size}`,
            `Funny mode: ${isFunnyMode() ? 'ON' : 'OFF'}`,
            `Liv bound: ${process.env.LIV_ID || 'no'}`,
            '',
            `Reminders (${relevantReminders.length}):`,
            reminderLines,
            '',
            'Config:',
            configLines
        ].join('\n');

        await reply(sock, msg, statusMessage);
    }
};
