import { knownMembers, superuserTier } from '../lib/config.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reminders } from '../lib/reminders.js';
import { activePesters, isFunnyMode, livQueues, shushedChats } from '../lib/state.js';
import { reply } from '../lib/wa.js';

function listOrNone(items, formatItem) {
    return items.length ? items.map(formatItem).join('\n') : 'none';
}

export default {
    name: 'state',
    scope: 'any', // works in both group and private chats
    configKey: 'state',
    match(body) {
        return body === '!state';
    },
    async handler(ctx) {
        const { sock, msg, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        const shushLines = listOrNone(
            [...shushedChats.entries()],
            ([chatId, s]) => `- ${chatId}: budget ${s.budget}, started by @${s.initiatorId.split('@')[0]}`
        );

        const livLines = listOrNone(
            [...livQueues.entries()],
            ([key, queue]) => `- ${key}: ${queue.length} queued`
        );

        const pesterLines = listOrNone([...activePesters], (key) => `- ${key}`);

        const reminderLines = listOrNone(
            reminders,
            (r) => `- "${r.message}" for @${r.authorId.split('@')[0]} in ${r.chatId}`
        );

        const knownMemberLines = listOrNone([...knownMembers], (id) => `- @${id.split('@')[0]}`);
        const superuserLines = listOrNone([...superuserTier], (id) => `- @${id.split('@')[0]}`);

        const statusMessage = [
            `Funny mode: ${isFunnyMode() ? 'ON' : 'OFF'}`,
            '',
            `Shushed chats (${shushedChats.size}):`,
            shushLines,
            '',
            `Liv queues (${livQueues.size}):`,
            livLines,
            '',
            `Active pesters (${activePesters.size}):`,
            pesterLines,
            '',
            `Reminders (${reminders.length}):`,
            reminderLines,
            '',
            `Known members (${knownMembers.size}):`,
            knownMemberLines,
            '',
            `Superuser tier (${superuserTier.size}):`,
            superuserLines
        ].join('\n');

        await reply(sock, msg, statusMessage);
    }
};
