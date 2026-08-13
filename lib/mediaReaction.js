import fs from 'fs';
import path from 'path';
import { fromRoot } from './paths.js';
import { pickWithoutRepeat } from './pickTracker.js';

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm']);

// Sends a random file from assets/<folderName> as an image or a looping
// video, picked via pickWithoutRepeat so the same meme doesn't turn up again
// until every other file in that folder has had a turn. `options` (e.g.
// { quoted: msg }) is Baileys' third sendMessage argument, not part of the
// message content itself — merging it into content (as this used to do)
// silently drops things like the reply-quote.
export async function sendRandomMedia(sock, jid, folderName, options = {}) {
    const dir = fromRoot('assets', folderName);

    let files;
    try {
        files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
    } catch (err) {
        console.error(`Failed to read assets/${folderName}:`, err);
        return false;
    }

    if (!files.length) {
        console.error(`No media files found in assets/${folderName}`);
        return false;
    }

    const file = pickWithoutRepeat(folderName, files);
    const buffer = fs.readFileSync(path.join(dir, file));
    const isVideo = VIDEO_EXTENSIONS.has(path.extname(file).toLowerCase());

    const content = isVideo ? { video: buffer, gifPlayback: true } : { image: buffer };
    await sock.sendMessage(jid, content, options);
    console.log(`Sent random media from assets/${folderName}: ${file}`);
    return true;
}
