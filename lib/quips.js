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

const pesters = fs.readFileSync(fromRoot('assets', 'pesters.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function randomPester() {
    return pickWithoutRepeat('pesters', pesters);
}

const duelWarnings = fs.readFileSync(fromRoot('assets', 'duelWarnings.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// Same shuffle bag as the quips and pesters above: every line gets used once
// before any repeats, so a countdown can't come out as the same shout four
// times over.
export function randomDuelWarning() {
    return pickWithoutRepeat('duelWarnings', duelWarnings);
}

export function randomShh() {
    const hCount = 3 + Math.floor(Math.random() * 6); // 3-8 H's
    return 'S' + 'H'.repeat(hCount);
}
