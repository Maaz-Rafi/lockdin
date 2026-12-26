import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bestKey, envValue } from './google-key.mjs';

/**
 * Where the Google voice key comes from. Files are read while the site runs, because a normal PM2 restart
 * keeps the settings the site was first started with and never notices an edited .env.local.
 *  1. The key Admin pasted, in its own file next to .env.local. Git ignores it and only the server can read it.
 *  2. .env.local as it is now.
 *  3. The settings the site was started with.
 */
const NAME = 'GOOGLE_TTS_API_KEY';
const PASTED = '.env.google-voice';
const file = (name: string) => path.join(/* turbopackIgnore: true */ process.cwd(), name);
const inFile = (name: string) => {
  try {
    return envValue(readFileSync(file(name), 'utf8'), NAME);
  } catch {
    return '';
  }
};

const shared = globalThis as typeof globalThis & { lockieGoogleKey?: { key: string; until: number }; lockiePastedKey?: string };

export function googleKey(): string {
  if (shared.lockieGoogleKey && shared.lockieGoogleKey.until > Date.now()) return shared.lockieGoogleKey.key;
  const key = bestKey([shared.lockiePastedKey, inFile(PASTED), inFile('.env.local'), process.env[NAME]]);
  shared.lockieGoogleKey = { key, until: Date.now() + 5000 };
  return key;
}

/** Keeps a key that was just proven to work. False when it only lasts until the next restart. */
export async function keepGoogleKey(key: string): Promise<boolean> {
  shared.lockiePastedKey = key;
  shared.lockieGoogleKey = undefined;
  const temp = file(`${PASTED}.${randomUUID()}`);
  try {
    await writeFile(temp, `${NAME}=${key}\n`, { mode: 0o600 });
    await rename(temp, file(PASTED));
    return true;
  } catch (error) {
    await unlink(temp).catch(() => {});
    console.warn('Google voice key could not be saved to disk', { code: (error as NodeJS.ErrnoException)?.code });
    return false;
  }
}
