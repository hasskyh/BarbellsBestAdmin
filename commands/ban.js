import { isBot } from '../lib/botIdentity.js';
import { isOwner, isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { humanDelay } from '../lib/time.js';
import { getQuotedKey, reply, resolveRequiredReplyTarget } from '../lib/wa.js';

// A superuser kick, scoped to the chat it's used in. Nothing is persisted —
// there's no banlist and no rejoin enforcement, so an invite link still gets
// them back in (at which point they're an unvetted first-message sender again,
// and the link/keyword filters apply as normal). Community-wide removal is
// firstMessageFilter's alone: scammers are unwelcome everywhere, whereas this
// is for chat-level housekeeping.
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
        if (await rejectUnlessAuthorized(sock, msg, await isSuperuserTier(sock, jid, authorId), 'You are not a superuser.')) return;

        const targetId = resolveRequiredReplyTarget(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to a message with !ban to remove that person from this group.');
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

        // Take the offending message down too — same delete !delete does,
        // just folded into the ban so it's one command instead of two.
        let deleted = false;
        try {
            await sock.sendMessage(jid, { delete: getQuotedKey(msg) });
            deleted = true;
        } catch (err) {
            console.error(`!ban: failed to delete the replied-to message from ${targetId}:`, err);
        }

        // This group only, deliberately: community-scoped removal is reserved
        // for the scam filter, where the person is unwelcome everywhere. A
        // superuser kicking a mate out of one chat shouldn't cost them the
        // whole community — especially since adding somebody back is the
        // fragile half of the operation.
        await humanDelay();
        const [result] = await sock.groupParticipantsUpdate(jid, [targetId], 'remove');
        const kicked = result?.status === '200';
        if (!kicked) {
            console.error(`!ban: removing ${targetId} from ${jid} returned status ${result?.status ?? 'unknown'}`);
        }

        // A "done" reply when either half actually failed would be a false
        // all-clear — worse than staying quiet, since the errors above are
        // already logged for whoever's watching.
        if (!deleted || !kicked) return;

        console.log(`!ban: ${authorId} banned ${targetId} from ${jid}`);
    }
};
