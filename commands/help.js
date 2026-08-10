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
            '!wiki <term> — search Wikipedia, sends a link to the top result',
            '!search <term> — sends the top 3 web search results',
            '!kys — sends a specific sticker',
            '!remindme <number> <seconds/minutes/hours/days> [message] — set a reminder',
            '!downvote — reacts 👎 to the owner\'s last 3 messages',
            '!<anything else> — searches for a gif matching your words'
        ];

        const lines = [...publicHelp];
        if (isSuperuserTier(authorId)) {
            lines.push(
                '',
                'Superuser commands:',
                '!adminme — become an admin (reply to someone to make them one instead)',
                '!unadmin — reply to someone to remove their admin status',
                '!delete — reply to a message to delete it',
                "!shhh (+ more h's) — mutes the chat, deleting up to 3 messages per h before it turns back on automatically",
                '!speak — turns shush mode back off early',
                '!ping — bot status, config, and reminders',
                '!unliv — reply to someone to clear their pending !liv queue',
                '!unpester — reply to someone to stop pestering them'
            );
        }
        if (isOwner(authorId)) {
            lines.push(
                '',
                'Owner commands:',
                '!laugh — reply to react 😂 to a message; send alone to toggle auto-react mode',
                '!coup — temporarily demotes other admins as a prank, then restores them',
                '!burnitall — deletes the 10 messages before it, no muting',
                '!sume — grants superuser tier (reply to someone to grant them instead)',
                '!unsu — reply to someone to revoke their superuser tier',
                '!liv <sentence> — reply to someone to queue it; each message they send after has a 1/20 chance of firing it as "<sentence> 👍" (stacks — call it again to queue more)',
                '!pester — reply to someone to start pestering them; every message they send after has a 1/10 chance of a random pesters.txt line as a reply (indefinite until !unpester, does not stack)'
            );
        }

        await reply(sock, msg, lines.join('\n'));
    }
};
