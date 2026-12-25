import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

/**
 * Voice and pictures are kept as plain files on the server, so a repeat costs nothing and starts at once.
 * The folder can be deleted at any time: whatever is missing is made again when somebody needs it.
 */
const root = () => process.env.TUTOR_CACHE_DIR?.trim() || path.join(/* turbopackIgnore: true */ process.cwd(), '.tutor-cache');

function location(name: string) {
  if (!/^[a-z0-9-]{8,80}\.(?:mp3|webp)$/.test(name)) throw new Error('Bad cache name');
  return path.join(/* turbopackIgnore: true */ root(), name.slice(0, 2), name);
}

export async function readCached(name: string): Promise<Buffer | null> {
  try {
    return await readFile(location(name));
  } catch {
    return null;
  }
}

export async function writeCached(name: string, data: Buffer) {
  const target = location(name);
  try {
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, data);
    await rename(temp, target);
  } catch (error) {
    // A full or read-only disk must not stop a lesson; it only means the next listener pays again.
    console.warn('AI Tutor could not save a file', { name, code: (error as NodeJS.ErrnoException)?.code });
  }
}
