import path from 'path';
import { fileURLToPath } from 'url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function fromRoot(...segments) {
    return path.join(ROOT_DIR, ...segments);
}
