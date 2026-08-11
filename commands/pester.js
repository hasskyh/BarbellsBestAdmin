import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { activePesters, saveRuntimeState } from '../lib/state.js';
import { getQuotedAuthor, reply } from '../lib/wa.js';

export default {
    name: 'pester',
    scope: 'group',
    configKey: 'pester',
    match(body) {
        return body === '!pester';
    },
    // Reply to someone to start pestering them indefinitely — every message
    // they send afterward has a small chance (see filters/pesterBomb.js) of
    // the bot replying with a random line from pesters.txt. Doesn't drain or
    // expire on its own; only !unpester turns it off.
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        const targetId = getQuotedAuthor(msg);
        if (!targetId) {
            await reply(sock, msg, 'Usage: reply to someone with !pester');
            return;
        }

        // The bot's own messages never get dispatched back through the
        // filters (see index.js), so pestering it would just sit dead
        // forever — refuse outright rather than leave inert clutter.
        if (targetId === botJid) {
            await reply(sock, msg, "Can't pester the bot itself.");
            return;
        }

        const stateKey = `${jid}:${targetId}`;
        if (activePesters.has(stateKey)) {
            console.log(`!pester: already active for ${targetId} in ${jid} — not stacking`);
            return;
        }

        activePesters.add(stateKey);
        saveRuntimeState();
        console.log(`!pester: activated for ${targetId} in ${jid}`);
    }
};
