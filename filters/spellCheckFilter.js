import { config } from '../lib/config.js';
import { findKnownMisspellings } from '../lib/spellcheck.js';
import { findGrammarMistakes } from '../lib/grammarcheck.js';
import { sendRandomMedia } from '../lib/mediaReaction.js';
import { humanDelay } from '../lib/time.js';

// LanguageTool's GRAMMAR category still throws the odd false positive on
// casual texting shorthand (e.g. "Bit close for comfort" reads as a missing
// article + a bad verb-form guess) — 1-3 matches isn't reliable enough to
// react to on its own, so grammar only counts once it clears this many.
const MIN_GRAMMAR_ISSUES = 3;

export default {
    name: 'spellCheck',
    // Runs after commands, alongside the other reactive/passive filters —
    // doesn't need to gate or stop anything else.
    order: 94,
    configKey: null, // gated per-check below (spellCheck/grammarCheck toggles)
    async run(ctx) {
        const { sock, msg, jid, authorId, body } = ctx;
        if (body.startsWith('!')) return; // commands aren't prose, nothing to check

        const misspelled = config.spellCheck ? findKnownMisspellings(body) : [];
        const allGrammarIssues = config.grammarCheck ? await findGrammarMistakes(body) : [];
        const grammarIssues = allGrammarIssues.length > MIN_GRAMMAR_ISSUES ? allGrammarIssues : [];

        const totalIssues = misspelled.length + grammarIssues.length;
        if (!totalIssues) return;

        console.log(`Spell/grammar check: ${misspelled.length} known misspelling(s) [${misspelled.map((m) => m.word).join(', ')}], ${grammarIssues.length}/${allGrammarIssues.length} grammar issue(s) (over the ${MIN_GRAMMAR_ISSUES} threshold) from ${authorId} in ${jid}`);

        // Reactions need every check that can feed them to be on too, not
        // just their own toggle — turning spellCheck or grammarCheck off
        // silences reactions even if the other alone would've triggered
        // one, so there's one master switch for "go quiet". Not symmetric:
        // re-enabling spellCheck/grammarCheck later doesn't also flip
        // spellCheckReactions back on.
        if (config.spellCheck && config.grammarCheck && config.spellCheckReactions) {
            await humanDelay();
            const folder = totalIssues > 1 ? 'strongReactionMemes' : 'mildReactionMemes';
            await sendRandomMedia(sock, jid, folder, { quoted: msg });
        }
    }
};
