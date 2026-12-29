/**
 * Pocket TTS (by Kyutai, weights CC BY 4.0) in the browser: hears a short recording and speaks English in that
 * voice. The order of steps follows sherpa-onnx's Pocket TTS code (Apache-2.0), on top of onnxruntime-web.
 */
export const RATE = 24000;
/** Sound comes in blocks of 80 milliseconds. */
export const BLOCK = 1920;
/** The longest recording the model may hear. More would not leave room in its memory for a long line. */
export const MAX_LISTEN = 22;
const ROOM = 640;
const STEPS = 5;
const AFTER_END = 3;
const CHUNK = 15;
const HEAT = Math.sqrt(0.7);

const hits = (bytes, pattern) => {
  const found = [];
  for (let at = bytes.indexOf(pattern[0]); at >= 0; at = bytes.indexOf(pattern[0], at + 1))
    if (pattern.every((byte, i) => bytes[at + i] === byte)) found.push(at);
  return found;
};
const changed = () => new Error('The voice model on the server is not the version this page knows. Run voice-model.sh again.');

/** The published listening model only hears the first second (24960 samples, written into the file). This sets the real length. */
export function hearAll(encoder, samples) {
  const at = hits(encoder, [0x80, 0x61, 0, 0, 0, 0, 0, 0]);
  if (at.length !== 1) throw changed();
  const copy = encoder.slice();
  new DataView(copy.buffer).setBigInt64(at[0], BigInt(samples), true);
  return copy;
}
/** The speaking model copies its whole memory for every 80 ms of sound. Less empty room makes it about a third faster. */
export function lessRoom(main) {
  const at = hits(main, [0x0a, 3, 8, 0xe8, 7]);
  if (at.length !== 42) throw changed();
  const copy = main.slice();
  for (const i of at) { copy[i + 3] = (ROOM & 127) | 128; copy[i + 4] = ROOM >> 7; }
  return copy;
}

/** SentencePiece: the best-scoring way to cut a text into the pieces the model knows. */
export function tokenizer(vocab, scores) {
  const longest = Math.max(...Object.keys(vocab).map((piece) => [...piece].length));
  const bytes = new TextEncoder();
  return (input) => {
    const text = [...(input.startsWith(' ') ? input : ` ${input}`).replaceAll(' ', '\u2581')];
    const best = new Array(text.length + 1).fill(-Infinity);
    const step = new Array(text.length + 1).fill(null);
    best[text.length] = 0;
    for (let i = text.length - 1; i >= 0; i--) {
      let piece = '';
      for (let j = i; j < text.length && j - i < longest; j++) {
        piece += text[j];
        if (!Object.hasOwn(vocab, piece)) continue;
        const score = (scores[piece] ?? 0) + best[j + 1];
        if (score > best[i]) { best[i] = score; step[i] = { ids: [vocab[piece]], next: j + 1 }; }
      }
      if (!step[i]) {
        // A sign the model has no piece for is spelled out in bytes.
        const names = [...bytes.encode(text[i])].map((byte) => `<0x${byte.toString(16).toUpperCase().padStart(2, '0')}>`);
        best[i] = best[i + 1] + names.reduce((sum, name) => sum + (scores[name] ?? 0), 0);
        step[i] = { ids: names.map((name) => vocab[name]).filter((id) => id !== undefined), next: i + 1 };
      }
    }
    const ids = [];
    for (let i = 0; i < text.length; i = step[i].next) ids.push(...step[i].ids);
    return ids;
  };
}

/** Short parts, each starting with a capital and ending with a stop: otherwise first and last words get lost. */
export function parts(text, shortest = 30, longest = 200) {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+(?:[.!?]+["')\]\u2019\u201d]*|$)(?=\s|$)|\S[^]*?(?:[.!?](?=\s)|$)/g) ?? [];
  const merged = [];
  let open = '';
  for (const sentence of sentences.map((part) => part.trim()).filter(Boolean)) {
    open = open ? `${open} ${sentence}` : sentence;
    if (open.length >= shortest) { merged.push(open); open = ''; }
  }
  if (open) merged.push(open);
  const cut = merged.flatMap((part) => {
    const out = [];
    let rest = part;
    while (rest.length > longest) {
      const head = rest.slice(0, longest);
      const at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': ')) + 1 || head.lastIndexOf(' ');
      const here = at > longest / 3 ? at : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : longest;
      out.push(rest.slice(0, here).trim());
      rest = rest.slice(here).trim();
    }
    return rest ? [...out, rest] : out;
  });
  return cut.map((part) => {
    const first = part[0].toUpperCase() + part.slice(1);
    return /[\p{L}\p{N}]$/u.test(first) ? `${first}.` : first;
  });
}

/** Repeatable noise, so the same line always comes out the same. */
export function noiseFrom(seed) {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (size) => Float32Array.from({ length: size }, () => HEAT * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
}

const KINDS = { float32: Float32Array, int64: BigInt64Array, bool: Uint8Array };

const start = (ort, data) => ort.InferenceSession.create(data, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

/**
 * What the model remembers of a voice. `recording` is mono sound at 24 kHz, made of whole blocks, ending in a
 * pause (see recording.mjs). This needs far more memory than speaking, so it runs in a worker of its own.
 */
export async function hearVoice(ort, file, recording) {
  const encoder = await start(ort, hearAll(await file('encoder'), recording.length));
  const [heard] = Object.values(await encoder.run({ audio: new ort.Tensor('float32', recording, [1, 1, recording.length]) }));
  return { data: Float32Array.from(heard.data), dims: [...heard.dims] };
}

/** `file(name)` fetches one model file. They are opened one by one and not kept, to save memory. */
export async function createVoice(ort, file, memory) {
  const float = (data, dims) => new ort.Tensor('float32', data, dims);
  const only = (out) => Object.values(out)[0];
  const blank = (session) => Object.fromEntries(session.inputMetadata.filter((input) => input.name.startsWith('state_')).map((input) => {
    const dims = input.shape.map((size) => (typeof size === 'number' ? size : 1));
    return [input.name, new ort.Tensor(input.type, new KINDS[input.type](dims.reduce((a, b) => a * b, 1)), dims)];
  }));
  /** Runs one step and keeps what the model remembers for the next one. */
  const carry = async (session, inputs, state) => {
    const out = await session.run({ ...inputs, ...state });
    for (const name of Object.keys(state)) state[name] = out[`out_${name}`];
    return out;
  };
  const noSound = () => float(new Float32Array(0), [1, 0, 32]);
  const noWords = () => float(new Float32Array(0), [1, 0, 1024]);

  const heard = float(memory.data, memory.dims);
  const main = await start(ort, lessRoom(await file('main')));
  const decoder = await start(ort, await file('decoder'));
  const reader = await start(ort, await file('reader'));
  const flow = await start(ort, await file('flow'));
  const encode = tokenizer(await file('vocab'), await file('scores'));
  // Every line starts from "I just heard this voice", so the recording is only listened to once.
  const ready = blank(main);
  await carry(main, { sequence: noSound(), text_embeddings: heard }, ready);

  async function sayPart(part, noise) {
    const ids = encode(part);
    const words = only(await reader.run({ token_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]) }));
    const state = { ...ready };
    await carry(main, { sequence: noSound(), text_embeddings: words }, state);
    let current = new Float32Array(32).fill(NaN);
    const blocks = [];
    let end = -1;
    const most = ROOM - heard.dims[1] - ids.length - 1;
    for (let step = 0; step < most; step++) {
      const out = await carry(main, { sequence: float(current, [1, 1, 32]), text_embeddings: noWords() }, state);
      if (end < 0 && out.eos_logit.data[0] > -4) end = step;
      if (end > 0 && step >= end + AFTER_END) break;
      const x = noise(32);
      for (let i = 0; i < STEPS; i++) {
        const { flow_dir: direction } = await flow.run({
          c: out.conditioning, s: float(new Float32Array([i / STEPS]), [1, 1]), t: float(new Float32Array([(i + 1) / STEPS]), [1, 1]), x: float(x, [1, 32]),
        });
        for (let k = 0; k < 32; k++) x[k] += direction.data[k] / STEPS;
      }
      current = Float32Array.from(x);
      blocks.push(current);
    }
    const sofar = blank(decoder);
    const sound = [];
    for (let at = 0; at < blocks.length; at += CHUNK) {
      const group = blocks.slice(at, at + CHUNK);
      const data = new Float32Array(group.length * 32);
      group.forEach((block, i) => data.set(block, i * 32));
      const out = await carry(decoder, { latent: float(data, [1, group.length, 32]) }, sofar);
      sound.push(Float32Array.from(out.audio_frame.data));
    }
    return joined(sound);
  }

  return {
    /** One line. A part that came out far too short or long for its words is made again with other noise. */
    async say(text) {
      const sound = [];
      for (const part of parts(text)) {
        let best = null;
        for (let seed = 1; seed <= 3; seed++) {
          const made = await sayPart(part, noiseFrom(seed));
          const off = oddness(part, made.length / RATE);
          if (!best || off < best.off) best = { made, off };
          if (!off) break;
        }
        sound.push(best.made);
      }
      return joined(sound);
    },
  };
}

/** 0 when the length fits the words. People say about 9 to 25 letters a second. */
export function oddness(text, seconds) {
  const letters = text.replace(/[^\p{L}\p{N}]/gu, '').length;
  const least = letters / 25;
  const most = letters / 7 + 2;
  return seconds < least ? least - seconds : seconds > most ? seconds - most : 0;
}

export function joined(pieces) {
  const whole = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) { whole.set(piece, at); at += piece.length; }
  return whole;
}
