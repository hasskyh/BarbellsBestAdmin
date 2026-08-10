import { isAdminTier } from '../lib/permissions.js';
import { shushedChats } from '../lib/state.js';

export default {
    name: 'speak',
    scope: 'group',
    configKey: 'shhh',
    match(body) {
        return body.toLowerCase() === '!speak';
    },
    async handler(ctx) {
        const { sock, jid, authorId } = ctx;
        if (!isAdminTier(authorId)) return;

        shushedChats.delete(jid);
        console.log(`!speak: shush mode OFF for ${jid}`);
        await sock.sendMessage(jid, { text: 'Alright, you can all speak now.' });
    }
};
