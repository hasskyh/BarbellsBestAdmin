import fs from 'fs';
import { fromRoot } from './paths.js';

const quips = fs.readFileSync(fromRoot('quips.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function randomQuip() {
    return quips[Math.floor(Math.random() * quips.length)];
}

const pesters = fs.readFileSync(fromRoot('pesters.txt'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function randomPester() {
    return pesters[Math.floor(Math.random() * pesters.length)];
}

export function randomShh() {
    const hCount = 3 + Math.floor(Math.random() * 6); // 3-8 H's
    return 'S' + 'H'.repeat(hCount);
}
