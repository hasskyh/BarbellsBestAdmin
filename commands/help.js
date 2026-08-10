import { isAdminTier, isSuperuser } from '../lib/permissions.js';
import { reply } from '../lib/wa.js';

export default {
    name: 'help',
    scope: 'any', // works in both group and private chats
    configKey: 'help',
    match(body, firstWord) {
        return firstWord === '!help';
    },
    async handler(ctx) {
        const { sock, msg, authorId } = ctx;

        const publicHelp = [
            '!wiki <term> — search Wikipedia, sends a link to the top result',
            '!search <term> — sends the top 3 web search results',
            '!kys — sends a specific sticker',
            '!remindme <number> <seconds/minutes/hours/days> [message] — set a reminder',
            '!downvote — reacts 👎 to the owner\'s last 3 messages',
            '!<anything else> — searches for a gif matching your words'
        ];

        const lines = [...publicHelp];
        if (isAdminTier(authorId)) {
            lines.push(
                '',
                'Admin commands:',
                '!modme — become admin (reply to someone to mod them instead)',
                '!unmod — reply to someone to remove their admin status',
                '!delete — reply to a message to delete it',
                "!shhh (+ more h's) — mutes the chat, deleting up to 3 messages per h before it turns back on automatically",
                '!speak — turns shush mode back off early',
                '!ping — bot status, config, and reminders'
            );
        }
        if (isSuperuser(authorId)) {
            lines.push(
                '',
                'Superuser commands:',
                '!laugh — reply to react 😂 to a message; send alone to toggle auto-react mode',
                '!coup — temporarily demotes other admins as a prank, then restores them',
                '!burnitall — deletes the 10 messages before it, no muting',
                '!sume — grants admin tier (reply to someone to grant them instead)',
                '!unsu — reply to someone to revoke their admin tier'
            );
        }

        await reply(sock, msg, lines.join('\n'));
    }
};
