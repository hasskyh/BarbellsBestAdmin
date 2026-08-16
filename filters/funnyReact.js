import { isFunnyMode } from '../lib/state.js';
import { humanDelay } from '../lib/time.js';

// While toggled on via !laugh, react to every message from anyone
export default {
    name: 'funnyReact',
    // Runs after commands — mirrors the trailing checks at the bottom of the
    // original monolithic handler.
    order: 90,
    configKey: 'laugh',
    async run(ctx) {
        const { sock, msg, jid } = ctx;
        if (!isFunnyMode()) return;

        await humanDelay();
        await sock.sendMessage(jid, { react: { text: '😂', key: msg.key } });
    }
};
