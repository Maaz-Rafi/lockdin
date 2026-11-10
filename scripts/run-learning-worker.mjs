import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const python = resolve(process.platform === 'win32'
  ? '.venv-worker/Scripts/python.exe'
  : '.venv-worker/bin/python');
if (!existsSync(python)) {
  console.error('Create .venv-worker and install worker/requirements.txt first. See docs/managed-learning.md.');
  process.exit(1);
}
const args = process.argv.slice(2);
const child = spawn(python, args[0] === '--test'
  ? ['tests/learning/worker_test.py', ...args.slice(1)]
  : ['worker/run.py', ...args], { stdio: 'inherit', windowsHide: true });
child.on('error', () => { console.error('Could not start the local worker.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
