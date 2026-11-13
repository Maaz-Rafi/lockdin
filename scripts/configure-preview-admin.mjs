import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { emitKeypressEvents } from 'node:readline';
import { hashPassword } from '../src/lib/auth/password.mjs';

const projectId = 'prj_n998diuhdjAvI24kLo6QCQTzQYxv';
const teamId = 'team_xkivCYvakfv2olYgAPuONFf5';
const team = 'hukum-sarkars-projects';
const administrator = 'maazrafi111@gmail.com';

function readPassword() {
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal.');
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdout.write('New staging-only admin password (12–256 characters, hidden): ');
  return new Promise((resolve, reject) => {
    let password;
    let value = '';
    const finish = (error) => {
      process.stdin.off('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(password);
    };
    const onKey = (input, key = {}) => {
      if (key.ctrl && key.name === 'c') return finish(new Error('Cancelled.'));
      if (key.name === 'return' || key.name === 'enter') {
        if (password !== undefined) {
          return finish(value === password ? undefined : new Error('Passwords do not match.'));
        }
        password = value;
        value = '';
        process.stdout.write('\nConfirm staging password (hidden): ');
        return;
      }
      if (key.name === 'backspace') {
        value = Array.from(value).slice(0, -1).join('');
      } else if (input && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f]/.test(input)) {
        value += input;
      }
    };
    process.stdin.on('keypress', onKey);
    process.stdin.resume();
  });
}

function vercel(cli, args, value) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args, '--scope', team],
      { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (part) => { output += part; });
    child.on('error', () => reject(new Error('Could not start the Vercel CLI.')));
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.on('error', () => {});
    child.stdin.end(value);
  });
}

try {
  const [cli] = process.argv.slice(2);
  if (!cli) throw new Error('Pass the path to the installed Vercel CLI entry point.');
  await access(cli).catch(() => { throw new Error('The Vercel CLI entry point could not be opened.'); });
  const link = await readFile('.vercel/project.json', 'utf8').then(JSON.parse).catch(() => null);
  if (link?.projectId !== projectId || link.orgId !== teamId || link.projectName !== 'lockdin') {
    throw new Error('Run this from the linked LOCKD.IN project folder.');
  }
  const password = await readPassword();
  const values = {
    ADMIN_PASSWORD_HASH: await hashPassword(password),
    ADMIN_SESSION_SECRET: randomBytes(48).toString('hex'),
    ADMIN_EMAIL: administrator,
  };
  for (const [name, value] of Object.entries(values)) {
    const { code } = await vercel(cli, ['env', 'add', name, '--environment', 'preview',
      '--project', projectId, '--sensitive', '--force', '--yes'], `${value}\n`);
    if (code !== 0) throw new Error(`Vercel could not configure ${name}. Check your Vercel sign-in and project access.`);
  }
  const verification = await vercel(cli, ['api', `/v9/projects/${projectId}/env?limit=100`, '--raw']);
  const records = verification.code === 0 ? JSON.parse(verification.output).envs : [];
  const verified = Object.keys(values).every((name) => records?.some((record) =>
    record.key === name && record.type === 'sensitive' && !record.gitBranch &&
    record.target?.length === 1 && record.target[0] === 'preview'));
  if (!verified) {
    throw new Error('The three Preview-only settings could not be verified in Vercel. Check the project environment settings.');
  }
  console.log('Preview administrator configuration saved. A new Preview deployment will use it.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
