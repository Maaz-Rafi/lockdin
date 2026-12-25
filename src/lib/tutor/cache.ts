import 'server-only';
import { mkdir, readdir, readFile, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises';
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
    const target = location(name);
    const data = await readFile(target);
    // Doubt answers are cleaned up by age, so one that is still being played stays young.
    if (name.startsWith(DOUBT)) void utimes(target, new Date(), new Date()).catch(() => {});
    return data;
  } catch {
    return null;
  }
}

/** False when the file could not be saved. */
export async function writeCached(name: string, data: Buffer): Promise<boolean> {
  const target = location(name);
  try {
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, data);
    await rename(temp, target);
    if (name.startsWith(DOUBT)) void tidyDoubts();
    return true;
  } catch (error) {
    // A full or read-only disk must not stop a lesson; it only means the next listener pays again.
    console.warn('AI Tutor could not save a file', { name, code: (error as NodeJS.ErrnoException)?.code });
    return false;
  }
}

/** Voice of answered doubts: the only files that pile up without limit, so they are the only ones removed. */
const DOUBT = 'd-';
const KEEP_DAYS = 30;
const maxBytes = () => (Number(process.env.TUTOR_DOUBT_AUDIO_GB) > 0 ? Number(process.env.TUTOR_DOUBT_AUDIO_GB) : 3) * 1024 ** 3;
let nextTidy = 0;

/** Removes doubt voices nobody played for 30 days, and the oldest ones when they take more than 3 GB. */
export async function tidyDoubts(now = Date.now(), force = false) {
  if (now < nextTidy && !force) return;
  nextTidy = now + 60 * 60 * 1000;
  try {
    const files: Array<{ path: string; at: number; size: number }> = [];
    const folder = path.join(/* turbopackIgnore: true */ root(), DOUBT);
    for (const file of await readdir(folder)) {
      if (!/^d-[0-9a-f]+\.mp3$/.test(file)) continue;
      const target = path.join(/* turbopackIgnore: true */ folder, file);
      const info = await stat(target);
      files.push({ path: target, at: info.mtimeMs, size: info.size });
    }
    let total = files.reduce((sum, file) => sum + file.size, 0);
    for (const file of files.sort((a, b) => a.at - b.at)) {
      const old = now - file.at > KEEP_DAYS * 86400000;
      if (!old && total <= maxBytes()) break;
      await unlink(file.path);
      total -= file.size;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') console.warn('AI Tutor could not tidy old voices', { code: (error as NodeJS.ErrnoException)?.code });
  }
}
