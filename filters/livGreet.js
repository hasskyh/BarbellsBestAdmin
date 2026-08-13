import { humanDelay } from '../lib/time.js';
import { reply } from '../lib/wa.js';

// Pre-bound by default via .env — LIV_ID isn't rebindable at runtime (no
// command mutates it), so this just tracks whatever the .env says
export default {
    name: 'livGreet',
    order: 91,
    configKey: 'livGreet',
    async run(ctx) {
        const { sock, msg, authorId } = ctx;
        const livId = process.env.LIV_ID || '';
        if (!livId || authorId !== livId) return;

        const shouldGreet = Math.random() < 0.01;
        console.log(`Liv greet roll: ${shouldGreet ? 'greeting' : 'skipped'}`);
        if (shouldGreet) {
            await humanDelay();
            await reply(sock, msg, 'Liv 👍');
        }
    }
};
