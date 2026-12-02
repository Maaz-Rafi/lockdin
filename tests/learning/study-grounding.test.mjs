import assert from 'node:assert/strict';
import test from 'node:test';
import { streamStudyContent } from '../../src/lib/gemini/stream-study.mjs';
import { choosePassages, citedPassages, isOverview, notePassages } from '../../src/lib/learning/grounding.mjs';
import { readEvents } from '../../src/lib/learning/sse.mjs';

const options = { apiKey: 'fixture-only', model: 'gemini-3.8-flash', prompt: 'fixture' };
const limits = { first: 50, primary: 120, combined: 1000 };
const encode = value => new TextEncoder().encode(value);
const candidate = (text, finishReason, thought = false) => ({
  candidates: [{ content: { parts: [{ text, thought }] }, finishReason }],
});
const frame = value => encode(`data: ${JSON.stringify(value)}\r\n\r\n`);
const answer = () => new Response(frame(candidate('Ready', 'STOP')));
const stalled = event => new Response(new ReadableStream({
  start(controller) { if (event) controller.enqueue(frame(event)); },
}));

test('first-text and finish deadlines each fall back once, with only validated output returned', async () => {
  for (const [event, expected] of [
    [candidate('internal', undefined, true), ['fallback', 'answering']],
    [candidate('partial'), ['answering', 'fallback', 'answering']],
  ]) {
    const phases = [];
    const urls = [];
    const result = await streamStudyContent(options, {
      signal: new AbortController().signal, limits,
      progress: phase => phases.push(phase),
      fetcher: async url => { urls.push(url); return urls.length === 1 ? stalled(event) : answer(); },
    });
    assert.equal(result.text, 'Ready');
    assert.equal(result.model, 'gemini-3.5-flash-lite');
    assert.equal(urls.length, 2);
    assert.ok(urls.every(url => url.endsWith(':streamGenerateContent?alt=sse')));
    assert.deepEqual(phases, expected);
  }
});

test('network errors and provider 5xx fall back, quota and permission errors do not', async () => {
  for (const status of [0, 500, 429, 403, 401]) {
    let attempts = 0;
    const run = streamStudyContent(options, {
      signal: new AbortController().signal,
      fetcher: async () => {
        if (++attempts > 1) return answer();
        if (status === 0) throw new TypeError('Network failure');
        return Response.json({}, { status });
      },
    });
    if (status === 0 || status >= 500) {
      assert.equal((await run).text, 'Ready');
      assert.equal(attempts, 2);
    } else {
      await assert.rejects(run, { status });
      assert.equal(attempts, 1);
    }
  }
});

test('a provider overload sends the smaller chapter prompt to the fallback model', async () => {
  const prompts = [];
  const result = await streamStudyContent({ ...options, fallbackPrompt: 'short chapter evidence' }, {
    signal: new AbortController().signal,
    fetcher: async (_url, init) => {
      prompts.push(JSON.parse(init.body).contents[0].parts[0].text);
      return prompts.length === 1 ? Response.json({}, { status: 503 }) : answer();
    },
  });
  assert.equal(result.text, 'Ready');
  assert.deepEqual(prompts, ['fixture', 'short chapter evidence']);
});

test('cancellation releases the provider stream without retrying', async () => {
  const abort = new AbortController();
  let requests = 0;
  let cancelled = false;
  const run = streamStudyContent(options, {
    signal: abort.signal, limits,
    progress: () => abort.abort(),
    fetcher: async () => {
      requests++;
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(frame(candidate('partial'))); },
        cancel() { cancelled = true; },
      }));
    },
  });
  await assert.rejects(run, { name: 'AbortError' });
  assert.equal(requests, 1);
  assert.equal(cancelled, true);
});

test('fallback uses the remaining combined budget', async () => {
  let requests = 0;
  await assert.rejects(streamStudyContent(options, {
    signal: new AbortController().signal,
    limits: { first: 100, primary: 160, combined: 300 },
    fetcher: async () => {
      requests++;
      return stalled(candidate('partial'));
    },
  }), { kind: 'TIMEOUT' });
  assert.equal(requests, 2);
});

test('SSE decodes split boundaries and multibyte characters', async () => {
  const bytes = frame({ answer: 'Kolkata – café' });
  const body = new ReadableStream({
    start(controller) {
      for (const value of bytes) controller.enqueue(Uint8Array.of(value));
      controller.close();
    },
  });
  const events = [];
  for await (const event of readEvents(body)) events.push(event);
  assert.deepEqual(events, [{ answer: 'Kolkata – café' }]);
});

test('overview includes later passages from each source and only validates actual citation labels', () => {
  assert.equal(isOverview('Explain the main concepts in my selected sources.'), true);
  assert.equal(isOverview('Generate study notes from these chapters.'), true);
  assert.equal(isOverview('Explain simply for me.'), true);
  const ids = Array.from({ length: 12 }, (_, index) => String(index));
  const passages = ids.flatMap(id => [1, 8, 16, 25].map(page_number => ({
    resource_id: id, page_number, content: 'Example evidence '.repeat(80),
  })));
  const selected = choosePassages(ids, passages, true);
  assert.equal(selected.filter(passage => passage.page_number === 25).length, 12);
  assert.ok(selected.reduce((total, passage) => total + passage.content.length, 0) <= 11200);
  assert.deepEqual(citedPassages('This is supported [S2] [S2].', selected), [selected[1]]);
  assert.equal(citedPassages('Invented [S99].', selected), null);
  const notes = notePassages({ id: 'note', content: 'One.\n\nSecond addresses ethnography.' }, 'ethnography', false);
  assert.equal(notes[0].paragraph, 2);
});
