import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** What the server remembers about the cloned voice. Read from disk once, then kept in step by clone.ts. */
const root = () => process.env.LOCKIE_VOICE_DIR?.trim() || path.join(/* turbopackIgnore: true */ process.cwd(), '.lockie-voice');
export const inVoice = (...parts: string[]) => path.join(/* turbopackIgnore: true */ root(), ...parts);

export type CloneState = { id: string; on: boolean; savedAt: string };
const shared = globalThis as typeof globalThis & { lockieClone?: { state: CloneState | null; lines: Set<string> } };

export function cloneMemory() {
  if (shared.lockieClone) return shared.lockieClone;
  let state: CloneState | null = null;
  const lines = new Set<string>();
  try {
    state = JSON.parse(readFileSync(inVoice('voice.json'), 'utf8')) as CloneState;
    for (const file of readdirSync(inVoice('lines'))) if (file.endsWith('.mp3')) lines.add(file.slice(0, -4));
  } catch {
    // No voice yet, or no line yet.
  }
  return (shared.lockieClone = { state: state?.id ? state : null, lines });
}
export const cloneOn = () => Boolean(cloneMemory().state?.on);
