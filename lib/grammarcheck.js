const LANGUAGETOOL_API = 'https://api.languagetool.org/v2/check';

// LanguageTool tags every match with a rule category. GRAMMAR is the one
// that's still wrong even in casual texting shorthand (subject-verb
// agreement, wrong tense, wrong pronoun) — everything else it flags
// (CASING, PUNCTUATION, STYLE...) is exactly what texting always
// "violates", so those are ignored here. TYPOS overlaps with our own
// spell-checker (lib/spellcheck.js) and is left to that instead.
export async function findGrammarMistakes(text) {
    const params = new URLSearchParams({ text, language: 'en-GB' });

    try {
        const res = await fetch(LANGUAGETOOL_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params
        });
        const data = await res.json();
        return (data?.matches || [])
            .filter((m) => m.rule?.category?.id === 'GRAMMAR')
            .map((m) => m.message);
    } catch (err) {
        console.error('Grammar check failed:', err);
        return [];
    }
}
