'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LoaderCircle, Mic, Square, Upload, Volume2 } from 'lucide-react';
import { fromInt16, listeningPart, toInt16 } from '@/lib/tutor/recording.mjs';
import { RATE } from '@/lib/tutor/pocket.mjs';
import { box, button, field, primary, problem } from './api';
import { idleJob, makeChapters, mostHands, onJob, readJob, setHands, stopMaking, timeFor, trySaying } from './clone-job';

type Chapter = { id: string; name: string; number: number; subject: string; total: number; have: number; letters: number };
type State = { model: boolean; voice: { id: string; on: boolean; savedAt: string } | null; chapters: Chapter[] };

const SCRIPT = [
  'Hey, Lockie here! Okay, so today we are doing accounting. I know, I know, you were hoping for literally anything else.',
  'But trust me, it is way easier than it looks. Think of it like splitting a bill with friends.',
  'Somebody paid. Somebody owes. And somebody has suddenly gone to the washroom.',
  'We will take it one step at a time, and by the end, you will be explaining it to your whole class. Ready? Let’s go!',
];
const TRY = 'Hey, Lockie here. Accounting is basically your bank statement, but with trust issues.';
const LONGEST = 45;

async function api<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin/tutor/voice${path}`, { cache: 'no-store', ...init }).catch(() => { throw new Error('The connection dropped. Please try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'That did not work. Please try again.');
  return data as T;
}
const act = (input: object) => api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });

/** Any sound file as one channel at 24 kHz, which is what the voice model wants. */
async function decode(file: Blob): Promise<Float32Array> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error('This browser cannot open that file. Use an MP3, M4A or WAV file.');
  });
  const mixed = new Float32Array(sound.length);
  for (let channel = 0; channel < sound.numberOfChannels; channel++)
    sound.getChannelData(channel).forEach((value, i) => { mixed[i] += value / sound.numberOfChannels; });
  return mixed;
}

function wav(sound: Float32Array): Blob {
  const samples = toInt16(sound);
  const head = new DataView(new ArrayBuffer(44));
  const text = (at: number, value: string) => [...value].forEach((letter, i) => head.setUint8(at + i, letter.charCodeAt(0)));
  text(0, 'RIFF'); head.setUint32(4, 36 + samples.byteLength, true); text(8, 'WAVEfmt '); head.setUint32(16, 16, true);
  head.setUint16(20, 1, true); head.setUint16(22, 1, true); head.setUint32(24, RATE, true); head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true); head.setUint16(34, 16, true); text(36, 'data'); head.setUint32(40, samples.byteLength, true);
  return new Blob([head, samples as BlobPart], { type: 'audio/wav' });
}
const saved = async () => {
  const response = await fetch('/api/admin/tutor/voice?file=recording', { cache: 'no-store' }).catch(() => null);
  if (!response?.ok) throw new Error('Your recording could not be loaded. Please try again.');
  return fromInt16(new Int16Array((await response.arrayBuffer()).slice(44)));
};
const minutes = (seconds: number) => (seconds < 90 ? 'about a minute' : `about ${Math.round(seconds / 60)} minutes`);

/** Lockie in a cloned voice: record once, hear it, then let this computer make the chapters. Costs nothing. */
export function CloneBox({ shown, onChange }: { shown: Set<string>; onChange: () => void }) {
  const [data, setData] = useState<State | null>(null);
  const [part, setPart] = useState<{ tag: string; sound: Float32Array; url: string } | null>(null);
  const [fresh, setFresh] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [text, setText] = useState(TRY);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const [player, setPlayer] = useState('');
  const job = useSyncExternalStore(onJob, readJob, idleJob);

  const load = useCallback(() => api<State>().then(setData).catch((reason) => setMessage({ ok: false, text: problem(reason) })), []);
  useEffect(() => { void load(); }, [load, job.finished]);
  useEffect(() => () => { if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);
  useEffect(() => {
    if (seconds === null) return;
    const timer = setTimeout(() => (seconds >= LONGEST ? recorder.current?.stop() : setSeconds(seconds + 1)), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const run = async (name: string, work: () => Promise<string | void>) => {
    setBusy(name);
    setMessage(null);
    try {
      const said = await work();
      if (said) setMessage({ ok: true, text: said });
    } catch (reason) {
      setMessage({ ok: false, text: problem(reason) });
    } finally {
      setBusy('');
    }
  };

  const use = async (file: Blob) => {
    if (file.size > 40e6) throw new Error('That file is too big. 20 to 40 seconds of talking is enough.');
    const result = listeningPart(await decode(file));
    if (!result.part) throw new Error(result.problem);
    if (part) URL.revokeObjectURL(part.url);
    setPart({ tag: `try-${Date.now()}`, sound: result.part, url: URL.createObjectURL(wav(result.part)) });
    setPlayer('');
    return `Got it: ${Math.round(result.part.length / RATE)} good seconds. Now hear Lockie say something in this voice.`;
  };
  const startMic = async () => {
    // Coming here from a student page keeps that page's stricter rules until the next reload.
    const rules = (document as { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy;
    if (rules && !rules.allowsFeature('microphone')) throw new Error('Reload this page once, then press Start recording again.');
    const stream = await navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }).catch(() => null);
    if (!stream) throw new Error('The microphone is blocked. Allow it next to the web address, or use a file from your phone.');
    const pieces: Blob[] = [];
    const machine = new MediaRecorder(stream);
    recorder.current = machine;
    machine.ondataavailable = (event) => pieces.push(event.data);
    machine.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      setSeconds(null);
      void run('use', () => use(new Blob(pieces, { type: machine.mimeType })));
    };
    machine.start();
    setSeconds(0);
  };
  const hear = () => run('hear', async () => {
    const sound = await trySaying(part?.tag ?? data!.voice!.id, part ? async () => part.sound.slice() : saved, text.trim().slice(0, 300) || TRY);
    if (player) URL.revokeObjectURL(player);
    setPlayer(URL.createObjectURL(sound));
  });
  const save = () => run('save', async () => {
    await api(`?consent=${agreed ? 'yes' : 'no'}`, { method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, body: wav(part!.sound) });
    URL.revokeObjectURL(part!.url);
    setPart(null);
    setFresh(false);
    setAgreed(false);
    setPlayer('');
    await load();
    onChange();
    return 'Saved. Now make the chapters below in this voice.';
  });

  if (!data) return message ? <p role="alert" className={`${box} text-sm text-[var(--danger-text)]`}>{message.text}</p> : null;
  const { voice } = data;
  const chapters = data.chapters.filter((chapter) => shown.has(chapter.id));
  const working = job.phase !== 'idle';
  const chapterRun = working && (job.phase === 'loading' ? busy !== 'hear' : Boolean(job.chapter));
  const open = !voice || fresh;
  const missing = chapters.filter((chapter) => chapter.have < chapter.total);
  const needs = (list: Chapter[]) => timeFor(list.reduce((sum, chapter) => sum + chapter.letters * (1 - chapter.have / chapter.total), 0), job);
  const make = (list: Chapter[]) => { setMessage(null); void makeChapters(list.map(({ id, name }) => ({ id, name })), saved); };
  const getting = `Getting ready: loading the voice model and listening to your recording, ${Math.round(job.loaded * 100)}%. The first time takes a few minutes, later about 20 seconds.`;
  const spin = <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />;

  return (
    <section className={`${box} space-y-4`} aria-labelledby="clone-title">
      <div>
        <h2 id="clone-title" className="text-lg font-semibold">Lockie in your voice (free)</h2>
        <p className="text-sm text-[var(--text-2)]">Record yourself once. After that this computer makes every lesson in your voice, at ₹0 per line. New doubts still use the Google voice, because they need an answer within seconds.</p>
      </div>

      {!data.model && (
        <p className="rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--on-accent-soft)]">
          One step is missing on the server. In the website folder, run <code className="font-semibold">bash deploy/oracle/voice-model.sh</code> once. It fetches the free voice model (about 200 MB). Then reload this page.
        </p>
      )}

      {data.model && open && (
        <div className="space-y-3">
          <h3 className="font-medium">1. Record about 30 seconds</h3>
          <blockquote className="space-y-1 rounded-lg bg-[var(--surface-2)] p-3">{SCRIPT.map((line) => <p key={line}>{line}</p>)}</blockquote>
          <p className="text-sm text-[var(--text-2)]">Quiet room, no fan, no music. Read it with the energy you want Lockie to have, and leave a small gap after every sentence.</p>
          <div className="flex flex-wrap items-center gap-2">
            {seconds === null ? (
              <button type="button" className={primary} disabled={Boolean(busy) || working} onClick={() => void run('mic', startMic)}><Mic size={16} aria-hidden="true" /> {part ? 'Record again' : 'Start recording'}</button>
            ) : (
              <button type="button" className={primary} onClick={() => recorder.current?.stop()}><Square size={16} aria-hidden="true" /> Stop, {seconds}s</button>
            )}
            <label className={`${button} cursor-pointer focus-within:border-[var(--accent)] ${busy || working || seconds !== null ? 'pointer-events-none opacity-50' : ''}`}>
              <Upload size={16} aria-hidden="true" /> Use a recording from my phone
              <input type="file" accept="audio/*,video/mp4,.m4a,.mp3,.wav" className="sr-only" disabled={Boolean(busy) || working || seconds !== null}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void run('use', () => use(file)); }} />
            </label>
            {fresh && seconds === null && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => { setFresh(false); setPart(null); setPlayer(''); setMessage(null); }}>Keep the old voice</button>}
          </div>
          {part && <audio controls src={part.url} aria-label="Your recording" className="w-full max-w-md" />}
        </div>
      )}

      {data.model && (part || (voice && !fresh)) && (
        <div className="space-y-2">
          <h3 className="font-medium">{part ? '2. Hear Lockie' : `Your voice is saved (${new Date(voice!.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })})`}</h3>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 flex-1 basis-72 gap-1 text-sm">What should Lockie say?
              <input className={field} value={text} maxLength={300} onChange={(event) => setText(event.target.value)} />
            </label>
            <button type="button" className={part ? primary : button} disabled={Boolean(busy) || working || seconds !== null} onClick={() => void hear()}>{busy === 'hear' ? spin : <Volume2 size={16} aria-hidden="true" />} Hear it</button>
          </div>
          {busy === 'hear' && <p role="status" className="text-sm">{job.phase === 'loading' ? getting : 'Speaking…'}</p>}
          {player && <audio controls autoPlay src={player} aria-label="Lockie in your voice" className="w-full max-w-md" />}
        </div>
      )}

      {part && player && (
        <div className="space-y-2">
          <h3 className="font-medium">3. Use it</h3>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> This is my own voice, or its owner clearly agreed that Lockie may use it.</label>
          {voice && <p className="text-sm text-[var(--danger-text)]">This replaces the voice you have now. Every chapter then has to be made again.</p>}
          <button type="button" className={primary} disabled={!agreed || Boolean(busy) || working} onClick={() => void save()}>{busy === 'save' && spin} Save this voice</button>
        </div>
      )}

      {data.model && voice && !fresh && (
        <div className="space-y-3">
          <h3 className="font-medium">Chapters in your voice</h3>
          {!chapters.length && <p className="text-sm text-[var(--text-2)]">No chapter of this semester is live yet. Publish one first, then make it here.</p>}
          {chapterRun && (
            <div className="space-y-2 rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--on-accent-soft)]" role="status">
              <p>{job.phase === 'loading' ? getting
                : `${job.chapter}: ${job.done} of ${job.total} lines, ${minutes(timeFor(job.left, job))} left.`} Keep this tab open and the laptop plugged in. It is fastest in a window of its own that stays visible.</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface)]"><div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${job.phase === 'loading' ? job.loaded * 100 : job.total ? (job.done / job.total) * 100 : 100}%` }} /></div>
              <button type="button" className={button} onClick={stopMaking}><Square size={16} aria-hidden="true" /> Stop. Finished lines are kept</button>
            </div>
          )}
          {job.error && <p role="alert" className="text-sm text-[var(--danger-text)]">{job.error}</p>}
          {mostHands() > 1 && missing.length > 0 && (
            <label className="grid w-fit gap-1 text-sm">How hard may this computer work?
              <select className={field} value={job.hands} disabled={working} onChange={(event) => setHands(Number(event.target.value))}>
                {['Light: 1 line at a time', 'Fast: 2 lines at a time', 'Faster: 3 lines at a time', 'Fastest: 4 lines at a time'].slice(0, mostHands()).map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
              </select>
              <span className="text-[var(--text-2)]">Each line uses about 0.7 GB of memory. Pick a lower one if the laptop gets slow or hot.</span>
            </label>
          )}
          <ul className="divide-y divide-[var(--line)]">
            {chapters.map((chapter) => (
              <li key={chapter.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 basis-60">{chapter.subject}: {chapter.number}. {chapter.name}
                  <span className="block text-[var(--text-2)]">{chapter.have === chapter.total ? (voice.on ? 'Students hear your voice.' : 'Ready, but switched off.')
                    : `${chapter.have ? `${chapter.have} of ${chapter.total} lines done. ` : ''}Needs ${minutes(needs([chapter]))} on this computer.`}</span>
                </span>
                {chapter.have < chapter.total && <button type="button" className={button} disabled={working || Boolean(busy)} onClick={() => make([chapter])}>{chapter.have ? 'Finish it' : 'Make it in my voice'}</button>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            {missing.length > 1 && <button type="button" className={primary} disabled={working || Boolean(busy)} onClick={() => make(missing)}>Make all {missing.length} ({minutes(needs(missing))})</button>}
            <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('switch', async () => { await act({ action: 'switch', on: !voice.on }); await load(); onChange(); return voice.on ? 'Off. Students hear the Google voice again.' : 'On. Finished chapters play in your voice.'; })}>{voice.on ? 'Switch my voice off' : 'Switch my voice on'}</button>
            <button type="button" className={button} disabled={Boolean(busy) || working} onClick={() => { setFresh(true); setPlayer(''); setMessage(null); }}>Record a new voice</button>
            <button type="button" className={button} disabled={Boolean(busy) || working} onClick={() => setAsking(!asking)}>Delete my voice</button>
          </div>
          {asking && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">
              <p className="flex-1 basis-60">This removes your recording and every line made with it from the server. Students go back to the Google voice.</p>
              <button type="button" className={button} onClick={() => { setAsking(false); void run('forget', async () => { await act({ action: 'forget' }); setPlayer(''); await load(); onChange(); return 'Deleted.'; }); }}>Yes, delete it</button>
            </div>
          )}
          <p className="text-sm text-[var(--text-2)]">A topic switches to your voice once all its lines are done. Change a line later and only that line has to be made again.</p>
        </div>
      )}

      <p role="status" className="text-sm">{message && <span className={message.ok ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'}>{message.text}</span>}</p>
      <p className="text-xs text-[var(--text-2)]">Voice model: <a className="underline" href="https://github.com/kyutai-labs/pocket-tts" target="_blank" rel="noreferrer">Pocket TTS by Kyutai</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, adjusted to hear longer recordings.</p>
    </section>
  );
}
