import { isBot } from '../lib/botIdentity.js';
import { getMentionedJids } from '../lib/wa.js';
import { sendRandomMedia } from '../lib/mediaReaction.js';
import { humanDelay } from '../lib/time.js';

// (?:'s|s)? tacks on possessive/plural forms — "skynet's", "clankers",
// "clanker's" all match, same as the bare words already did via \b

// const SKYNET_REGEX = /\b(?:sky\s?net|clanker)(?:'s|s)?\b/i;
const SKYNET_REGEX = /\bsky\s?net\b/i; 
const SKYNET_MEMES_FOLDER = 'randomReactionMemes/skynetMentioned';

export default {
    name: 'skynet',
    // Runs after commands, alongside the other reactive/passive filters —
    // doesn't need to gate or stop anything else.
    order: 95,
    configKey: 'skynet',
    async run(ctx) {
        const { sock, msg, jid, botJid, body } = ctx;
        const mentioned = SKYNET_REGEX.test(body) || getMentionedJids(msg).some(isBot);
        if (!mentioned) return;

        console.log(`Skynet mention detected in ${jid}`);
        await humanDelay();
        await sendRandomMedia(sock, jid, SKYNET_MEMES_FOLDER, { quoted: msg });
    }
};
