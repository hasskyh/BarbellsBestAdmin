import { isSuperuserTier, isOwner } from '../lib/permissions.js';
import { reply } from '../lib/wa.js';

export default {
    name: 'help',
    scope: 'any', // works in both group and private chats
    configKey: 'help',
    match(body, firstWord) {
        return firstWord === '!help';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;

        const publicHelp = [
            '!ping: Bot uptime',
            '!wiki <term>: search Wikipedia, sends a link to the top result',
            '!search <term>: sends top 3 web search results',
            '!remindme <number> <seconds/minutes/hours/days> [message]: set a reminder'
        ];

        const lines = [...publicHelp];
        if (await isSuperuserTier(sock, jid, authorId)) {
            lines.push(
                '',
                'Admin commands:',
                '!adminme: grants admin tier',
                '!unadmin: revokes admin status',
                '!ban: bans someone, deletes their message, and sweeps through all chats removing them',
                '!delete: delete message',
                '!ping: bot status, config, and reminders',
                '!toggle <name>: turns a command on/off (names match !ping\'s config list)',
            );
        }
        if (isOwner(authorId)) {
            lines.push(
                '',
                'Owner commands:',
                '!log (+ more g\'s): recent bot log lines, each extra g reaches one chunk further back',
                '!state: reminders, known members, and superuser tier',
            );
        }

        await reply(sock, msg, lines.join('\n'));
    }
};
