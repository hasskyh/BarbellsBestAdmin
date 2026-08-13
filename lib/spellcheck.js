import dictionary from 'dictionary-en-gb';
import nspell from 'nspell';
import { allowedWords } from './config.js';

// dictionary-en-gb resolves its {aff, dic} data via a top-level await, so by
// the time this import settles the dictionary is already loaded — no
// callback dance needed, unlike the older dictionary-* API.
const spell = nspell(dictionary);

const WORD_REGEX = /[A-Za-z']+/g;
const LINK_REGEX = /(https?:\/\/[^\s]+)|(www\.[^\s]+)/gi;
const MIN_WORD_LENGTH = 3;

// Flags words nspell doesn't recognise as real English (British spellings,
// via dictionary-en-gb) and that haven't been explicitly whitelisted via
// !allow. Slang/references are expected to trip this until someone allows
// them — that's the whole point of the !allow workflow, not a bug to fix here.
export function findMisspelledWords(text) {
    const words = text.replace(LINK_REGEX, ' ').match(WORD_REGEX) || [];
    const seen = new Set();
    const misspelled = [];

    for (const rawWord of words) {
        const word = rawWord.toLowerCase();
        if (word.length < MIN_WORD_LENGTH || seen.has(word)) continue;
        seen.add(word);

        if (allowedWords.has(word) || spell.correct(rawWord)) continue;
        misspelled.push(word);
    }

    return misspelled;
}
