import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { livQueues, saveRuntimeState } from '../lib/state.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

export default {
    name: 'unliv',
    scope: 'group',
    configKey: 'liv',
    match(body) {
        return body === '!unliv';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        const targetId = getQuotedAuthor(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to someone with !unliv to clear their pending !liv queue.');
            return;
        }

        const stateKey = `${jid}:${targetId}`;
        const hadQueue = livQueues.delete(stateKey);
        saveRuntimeState();
        console.log(`!unliv: cleared ${targetId}'s queue in ${jid} (had pending: ${hadQueue})`);
    }
};
