import { allowWord } from '../lib/config.js';
import { isOwner, rejectUnlessAuthorized } from '../lib/permissions.js';
import { getQuotedText, reply } from '../lib/wa.js';

const MISSPELLING_REGEX = /Possible misspelling: "(.+?)"/;

export default {
    name: 'allow',
    scope: 'any', // the misspelling DM (and any reply to it) happens in the owner's DM with the bot
    configKey: 'allow',
    match(body) {
        return body.trim().toLowerCase() === '!allow';
    },
    async handler(ctx) {
        const { sock, msg, authorId } = ctx;
        if (await rejectUnlessAuthorized(sock, msg, isOwner(authorId), 'You are not the owner.')) return;

        const match = getQuotedText(msg).match(MISSPELLING_REGEX);
        if (!match) {
            await reply(sock, msg, 'Reply to one of my misspelling DMs with !allow to whitelist that word.');
            return;
        }

        const word = match[1].toLowerCase();
        allowWord(word);
        console.log(`!allow: whitelisted "${word}" by ${authorId}`);
        await reply(sock, msg, `✅ "${word}" is now allowed.`);
    }
};
