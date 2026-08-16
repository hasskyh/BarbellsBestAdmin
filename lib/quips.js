import fs from 'fs';
import { fromRoot } from './paths.js';
import { pickWithoutRepeat } from './pickTracker.js';

const quips = fs.readFileSync(fromRoot('assets', 'quips.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function randomQuip() {
    return pickWithoutRepeat('quips', quips);
}
