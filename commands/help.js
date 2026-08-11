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
        const { sock, msg, authorId } = ctx;

        const publicHelp = [
            '!ping: Bot uptime',
            '!wiki <term>: search Wikipedia, sends a link to the top result',
            '!search <term>: sends top 3 web search results',
            '!kys: send a message',
            '!remindme <number> <seconds/minutes/hours/days> [message]: set a reminder',
            '!downvote: reacts 👎 to the owner\'s last 3 messages',
            '!liv <sentence>: reply to someone to queue it; each message they send after has a 1/20 chance of firing it as "<sentence> 👍" (stacks)',
            '!<anything else>: searches for a gif matching your words'
        ];

        const lines = [...publicHelp];
        if (isSuperuserTier(authorId)) {
            lines.push(
                '',
                'Superuser commands:',
                '!adminme: grants admin tier',
                '!unadmin: revokes admin status',
                '!delete: delete message',
                "!shhh (+ more h's): mutes the chat by removing messages. A longer command gives you a longer silence.",
                '!speak: turns shush mode off',
                '!ping: bot status, config, and reminders',
                '!unliv: stop !living',
                '!unpester: stop pestering',
            );
        }
        if (isOwner(authorId)) {
            lines.push(
                '',
                'Owner commands:',
                '!laugh: get what you deserve',
                '!coup: stages a coup',
                '!burnitall: deletes the 10 messages before it',
                '!sume: grants superuser tier',
                '!unsu: revokes superuser tier',
                '!pester: reply to someone to start pestering them with random lines'
            );
        }

        await reply(sock, msg, lines.join('\n'));
    }
};
