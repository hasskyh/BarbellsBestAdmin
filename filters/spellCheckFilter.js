import { config } from '../lib/config.js';
import { ownerId } from '../lib/permissions.js';
import { findMisspelledWords } from '../lib/spellcheck.js';
import { findGrammarMistakes } from '../lib/grammarcheck.js';
import { sendRandomMedia } from '../lib/mediaReaction.js';
import { humanDelay } from '../lib/time.js';

// One DM per flagged word, sent to the owner — reply !allow to any of these
// to whitelist that word (see commands/allow.js, which parses the word back
// out of this exact text via getQuotedText). Grammar issues don't get this
// treatment: there's no single word to whitelist for a subject-verb
// agreement mistake, so they only ever affect reaction severity below.
async function notifyOwner(sock, word) {
    const owner = ownerId();
    if (!owner) return;
    await sock.sendMessage(owner, { text: `Possible misspelling: "${word}"\nReply to this message with !allow to whitelist it.` });
}

export default {
    name: 'spellCheck',
    // Runs after commands, alongside the other reactive/passive filters —
    // doesn't need to gate or stop anything else.
    order: 94,
    configKey: null, // gated per-check below (spellCheck/grammarCheck toggles)
    async run(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (body.startsWith('!')) return; // commands aren't prose, nothing to check

        const misspelled = config.spellCheck ? findMisspelledWords(body) : [];
        const grammarIssues = config.grammarCheck ? await findGrammarMistakes(body) : [];

        // A single grammar mistake alone is too common in normal texting to
        // react to — it only counts once there's more than one, or
        // alongside at least one genuine misspelling
        if (!misspelled.length && grammarIssues.length <= 1) return;

        console.log(`Spell/grammar check: ${misspelled.length} misspelling(s) [${misspelled.join(', ')}], ${grammarIssues.length} grammar issue(s) from ${authorId} in ${jid}`);

        // Reactions need every check that can feed them to be on too, not
        // just their own toggle — turning spellCheck or grammarCheck off
        // silences reactions even if the other alone would've triggered
        // one, so there's one master switch for "go quiet" while the
        // allow-list gets built up (DMs still land, !allow still works).
        // Not symmetric: re-enabling spellCheck/grammarCheck later doesn't
        // also flip spellCheckReactions back on.
        if (config.spellCheck && config.grammarCheck && config.spellCheckReactions) {
            await humanDelay();
            const totalIssues = misspelled.length + grammarIssues.length;
            const folder = totalIssues > 1 ? 'strongReactionMemes' : 'mildReactionMemes';
            await sendRandomMedia(sock, jid, folder, { quoted: msg });
        }

        for (const word of misspelled) {
            await notifyOwner(sock, word);
        }
    }
};
