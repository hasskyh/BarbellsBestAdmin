import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { activePesters, saveRuntimeState } from '../lib/state.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

export default {
    name: 'unpester',
    scope: 'group',
    configKey: 'pester',
    match(body) {
        return body === '!unpester';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        const targetId = getQuotedAuthor(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to someone with !unpester to stop pestering them.');
            return;
        }

        const stateKey = `${jid}:${targetId}`;
        const wasActive = activePesters.delete(stateKey);
        saveRuntimeState();
        console.log(`!unpester: cleared ${targetId} in ${jid} (was active: ${wasActive})`);
    }
};
