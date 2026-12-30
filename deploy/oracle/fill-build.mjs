// Builds the site without any keys (`build`, on GitHub) and later puts the server's own public settings in (`fill <folder>`).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Every browser that opens the site sees this address. The code compares it with fixed text, so it has to be real while building. */
export const DATABASE = 'https://cbspfkhtjigovxjhfrst.supabase.co';
/** These two are swapped for the real values on the server. */
export const STAND_INS = {
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'lockdin-build-public-key-goes-here',
  NEXT_PUBLIC_APP_URL: 'https://lockdin-build-address.invalid',
};
const TEXT = /\.(js|mjs|cjs|json|html|rsc|css|txt|xml|body|meta|webmanifest)$/;

function* files(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile() && TEXT.test(entry.name)) yield path;
  }
}

/** @param {string} folder @param {Record<string, string | undefined>} env */
export function fill(folder, env) {
  if (!existsSync(join(folder, 'BUILD_ID'))) throw new Error('This is not a finished build.');
  if (env.NEXT_PUBLIC_SUPABASE_URL !== DATABASE) throw new Error('This server uses another database than the finished build.');
  const swaps = Object.entries(STAND_INS).map(([name, stand]) => {
    const value = env[name]?.trim() ?? '';
    // The values land inside scripts, so nothing that could end a piece of text is allowed.
    if (!/^[\w.:/-]{8,2000}$/.test(value)) throw new Error(`${name} is missing or has unexpected characters.`);
    return [stand, value];
  });
  // Next.js makes a few secrets for itself in every build. The downloaded ones are public, so this server gets its own.
  const preview = JSON.parse(readFileSync(join(folder, 'prerender-manifest.json'), 'utf8')).preview;
  for (const secret of Object.values(preview)) swaps.push([secret, randomBytes(secret.length / 2).toString('hex')]);
  const actions = JSON.parse(readFileSync(join(folder, 'server/server-reference-manifest.json'), 'utf8')).encryptionKey;
  if (actions) swaps.push([actions, randomBytes(32).toString('base64')]);

  let changed = 0;
  for (const path of files(folder)) {
    const before = readFileSync(path, 'utf8');
    let after = before;
    for (const [from, to] of swaps) after = after.replaceAll(from, () => to);
    if (after === before) continue;
    writeFileSync(path, after);
    changed += 1;
  }
  for (const path of files(folder))
    if (/lockdin-build-(public-key|address)/.test(readFileSync(path, 'utf8'))) throw new Error(`A stand-in is still in ${path}.`);
  return changed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [task, folder] = process.argv.slice(2);
  if (task === 'build') {
    const done = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build', '--webpack'], {
      stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: DATABASE, ...STAND_INS },
    });
    process.exitCode = done.status ?? 1;
  } else if (task === 'fill' && folder) {
    try {
      console.log(`Settings of this server are in (${fill(folder, process.env)} files).`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'The build could not be prepared.');
      process.exitCode = 1;
    }
  } else {
    console.error('Use: fill-build.mjs build | fill-build.mjs fill <folder>');
    process.exitCode = 1;
  }
}
