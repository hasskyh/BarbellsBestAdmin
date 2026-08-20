import { knownMembers, superuserTier } from '../lib/config.js';
import { displayGroupName } from '../lib/groupNames.js';
import { displayName } from '../lib/names.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reminders } from '../lib/reminders.js';
import { activePesters, isFunnyMode, livQueues, shushedChats, shushedUsers } from '../lib/state.js';
import { reply } from '../lib/wa.js';

function listOrNone(items, formatItem) {
    return items.length ? items.map(formatItem).join('\n') : 'none';
}

// livQueues/activePesters/shushedUsers keys are "${chatJid}:${targetId}" — resolve both halves
function formatChatPersonKey(key) {
    const [chatId, personId] = key.split(':');
    return `${displayGroupName(chatId)}: ${displayName(personId)}`;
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
            ([chatId, s]) => `- ${displayGroupName(chatId)}: budget ${s.budget}, started by ${displayName(s.initiatorId)}`
        );

        const shushedPersonLines = listOrNone(
            [...shushedUsers.entries()],
            ([key, s]) => `- ${formatChatPersonKey(key)}: budget ${s.budget}, started by ${displayName(s.initiatorId)}`
        );

        const livLines = listOrNone(
            [...livQueues.entries()],
            ([key, queue]) => `- ${formatChatPersonKey(key)}: ${queue.length} queued`
        );

        const pesterLines = listOrNone([...activePesters], (key) => `- ${formatChatPersonKey(key)}`);

        const reminderLines = listOrNone(
            reminders,
            (r) => `- "${r.message}" for ${displayName(r.authorId)} in ${displayGroupName(r.chatId)}`
        );

        const knownMemberLines = listOrNone([...knownMembers], (id) => `- ${displayName(id)}`);
        const superuserLines = listOrNone([...superuserTier], (id) => `- ${displayName(id)}`);

        const statusMessage = [
            `Funny mode: ${isFunnyMode() ? 'ON' : 'OFF'}`,
            '',
            `Shushed chats (${shushedChats.size}):`,
            shushLines,
            '',
            `Shushed people (${shushedUsers.size}):`,
            shushedPersonLines,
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
