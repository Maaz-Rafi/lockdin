import 'server-only';

import { spawn } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const WORKFLOW_DISPATCH_URL =
  'https://api.github.com/repos/Maaz-Rafi/lockdin/actions/workflows/production-document-processor.yml/dispatches';
const LOCAL_COOLDOWN_MS = 15_000;

function githubToken(): string {
  const token = process.env.LOCKDIN_GITHUB_DISPATCH_TOKEN?.trim() || '';
  return token && !token.includes('your-') ? token : '';
}

function localWorkerPython(): string | null {
  const python = resolve(
    process.cwd(),
    process.platform === 'win32' ? '.venv-worker/Scripts/python.exe' : '.venv-worker/bin/python',
  );
  const envFile = resolve(process.cwd(), '.env.worker.local');
  const script = resolve(process.cwd(), 'worker/oracle_worker.py');
  return existsSync(python) && existsSync(envFile) && existsSync(script) ? python : null;
}

export function workerDispatchConfigured(): boolean {
  return Boolean(localWorkerPython() || githubToken());
}

export async function triggerProductionWorker(): Promise<boolean> {
  const python = localWorkerPython();
  if (python) {
    try {
      const lockPath = join(tmpdir(), 'lockdin-worker-wake.lock');
      if (existsSync(lockPath)) {
        const ageMs = Date.now() - statSync(lockPath).mtimeMs;
        if (ageMs < LOCAL_COOLDOWN_MS) return true;
      }
      writeFileSync(lockPath, String(Date.now()), 'utf8');
      const child = spawn(python, ['worker/oracle_worker.py', '--once'], {
        cwd: process.cwd(),
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return true;
    } catch (error) {
      console.warn('Local worker trigger failed', {
        code: error instanceof Error ? error.name : 'unknown',
      });
    }
  }

  const token = githubToken();
  if (!token) return false;
  try {
    const response = await fetch(WORKFLOW_DISPATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'master', inputs: { passes: '4' } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.warn('Production worker dispatch returned non-OK status', { status: response.status });
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Production worker dispatch failed', {
      code: error instanceof Error ? error.name : 'unknown',
    });
    return false;
  }
}
