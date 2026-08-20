import { isBot } from '../lib/botIdentity.js';
import { removeFromCommunity } from '../lib/community.js';
import { isOwner, isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { reply, resolveRequiredReplyTarget } from '../lib/wa.js';

// Manual counterpart to what firstMessageFilter does automatically: throw
// someone out of the whole community rather than the one chat. Nothing is
// persisted — there's no banlist and no rejoin enforcement, so an invite link
// still gets them back in (at which point they're an unvetted first-message
// sender again, and the link/keyword filters apply as normal).
export default {
    name: 'ban',
    scope: 'group',
    configKey: 'ban',
    // firstWord rather than an exact body match, so a stray argument ("!ban
    // 447…") lands on the usage hint below instead of falling through to the
    // gif search
    match(body, firstWord) {
        return firstWord === '!ban';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to a message with !ban to remove that person from the whole community.');
            return;
        }

        // The owner is unreachable through any command (see lib/permissions.js)
        // and banning the bot would just have it remove itself
        if (isOwner(targetId)) {
            await reply(sock, msg, "Can't ban the owner.");
            return;
        }
        if (isBot(targetId)) {
            await reply(sock, msg, "Can't ban the bot itself.");
            return;
        }

        await humanDelay();
        const scope = await removeFromCommunity(sock, jid, targetId);

        await humanDelay();
        await reply(sock, msg, scope === 'community'
            ? `🔨 @${targetId.split('@')[0]} removed from the community.`
            : `🔨 @${targetId.split('@')[0]} removed from this group — community-wide removal wasn't available (see the log).`,
            { mentions: [targetId] });

        console.log(`!ban: ${authorId} banned ${targetId} (${scope === 'community' ? 'community-wide' : 'this group only'})`);
    }
};
