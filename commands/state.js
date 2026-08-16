import { knownMembers, superuserTier } from '../lib/config.js';
import { displayGroupName } from '../lib/groupNames.js';
import { displayName } from '../lib/names.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { reminders } from '../lib/reminders.js';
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

        const reminderLines = listOrNone(
            reminders,
            (r) => `- "${r.message}" for ${displayName(r.authorId)} in ${displayGroupName(r.chatId)}`
        );

        const knownMemberLines = listOrNone([...knownMembers], (id) => `- ${displayName(id)}`);
        const superuserLines = listOrNone([...superuserTier], (id) => `- ${displayName(id)}`);

        const statusMessage = [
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
