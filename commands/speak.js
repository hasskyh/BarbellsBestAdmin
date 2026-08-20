import { isSuperuserTier, rejectUnlessAuthorized } from '../lib/permissions.js';
import { shushedChats, shushedUsers, saveRuntimeState } from '../lib/state.js';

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

        // Wipes the slate clean for everyone: a chat-wide shush and every
        // per-person one in this chat go together, so nobody is left muted by
        // a reply-shush after the chat has been let speak again
        let lifted = 0;
        for (const stateKey of [...shushedUsers.keys()]) {
            if (stateKey.startsWith(`${jid}:`)) {
                shushedUsers.delete(stateKey);
                lifted++;
            }
        }

        saveRuntimeState();
        console.log(`!speak: shush mode OFF for ${jid} (${lifted} per-person shush(es) lifted)`);
        await sock.sendMessage(jid, { text: 'Alright, you can all speak now.' });
    }
};
