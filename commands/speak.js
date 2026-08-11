import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { shushedChats, saveRuntimeState } from '../lib/state.js';

export default {
    name: 'speak',
    scope: 'group',
    configKey: 'shhh',
    match(body) {
        return body.toLowerCase() === '!speak';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isSuperuserTier(authorId), 'You are not a superuser.')) return;

        shushedChats.delete(jid);
        saveRuntimeState();
        console.log(`!speak: shush mode OFF for ${jid}`);
        await sock.sendMessage(jid, { text: 'Alright, you can all speak now.' });
    }
};
