import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { emitKeypressEvents } from 'node:readline';
import { hashPassword } from '../src/lib/auth/password.mjs';

function hiddenPrompt(label) {
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal.');
  process.stdout.write(label);
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      process.stdin.off('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onKey = (text, key = {}) => {
      if (key.ctrl && key.name === 'c') return finish(new Error('Cancelled.'));
      if (key.name === 'return' || key.name === 'enter') return finish();
      if (key.name === 'backspace') { value = value.slice(0, -1); return; }
      if (text && !key.ctrl && !key.meta && !/[\r\n\x00-\x1f\x7f]/.test(text)) value += text;
    };
    process.stdin.on('keypress', onKey);
  });
}

try {
  const password = await hiddenPrompt('New admin password (12–256 characters, hidden): ');
  const confirm = await hiddenPrompt('Confirm password (hidden): ');
  if (password !== confirm) throw new Error('Passwords do not match. Nothing was changed.');
  const hash = await hashPassword(password);
  const path = new URL('../.env.local', import.meta.url);
  let env = await readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
  const updates = { ADMIN_EMAIL: 'maazrafi111@gmail.com', ADMIN_PASSWORD_HASH: hash, ADMIN_SESSION_SECRET: randomBytes(48).toString('hex') };
  for (const [key, value] of Object.entries(updates)) {
    const pattern = new RegExp(`^${key}=.*$`, 'gm');
    env = pattern.test(env) ? env.replace(pattern, `${key}=${value}`) : `${env.trimEnd()}\n${key}=${value}\n`;
  }
  await writeFile(path, env.trimStart(), { mode: 0o600 });
  console.log('Admin password saved as a salted hash in .env.local. Restart the server. Previous password sessions are invalidated.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
