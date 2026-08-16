import fs from 'fs';
import { fromRoot } from './paths.js';

// Curated common-misspellings dictionary (NOT a full English dictionary) —
// every entry here is a SPECIFIC known wrong spelling with a specific
// correction, so slang/casual texting shorthand never gets flagged the way
// it did checking against "anything not in a full dictionary" (the old
// nspell approach). Combines the base + GB-specific lists, the same
// combination the package itself uses for an "en-gb" locale (see its
// cspell-ext.json) — read straight off disk since the package only exports
// its cspell-ext.json, not these files, as an importable subpath.
const DICT_DIR = fromRoot('node_modules', '@cspell', 'dict-en-common-misspellings', 'dict');

function loadEntries(file) {
    const data = JSON.parse(fs.readFileSync(`${DICT_DIR}/${file}`, 'utf-8'));
    return data.dictionaryDefinitions[0].suggestWords;
}

// "wrongword->right1, right2" per entry
const MISSPELLINGS = new Map();
for (const file of ['dict-en.json', 'dict-en-gb.json']) {
    for (const entry of loadEntries(file)) {
        const [wrong, corrections] = entry.split('->');
        MISSPELLINGS.set(wrong, corrections.split(', '));
    }
}

const WORD_REGEX = /[A-Za-z']+/g;

// Returns [{ word, corrections }] for each word in `text` that's a known
// entry in the misspellings list — an O(1) Map lookup per word, not a
// dictionary-completeness check, so nothing outside this curated list ever
// gets flagged.
export function findKnownMisspellings(text) {
    const words = text.match(WORD_REGEX) || [];
    const seen = new Set();
    const found = [];

    for (const rawWord of words) {
        const word = rawWord.toLowerCase();
        if (seen.has(word)) continue;
        seen.add(word);

        const corrections = MISSPELLINGS.get(word);
        if (corrections) found.push({ word, corrections });
    }

    return found;
}
