import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeUsage } from '../../src/lib/ai/usage.mjs';
import { streamStudyContent } from '../../src/lib/gemini/stream-study.mjs';

const controls={signal:new AbortController().signal};
const args={apiKey:'synthetic-key',model:'gemini-3.8-flash',prompt:'Synthetic academic exercise.'};
const packet = payload => 'data: '+JSON.stringify(payload)+'\n\n';

test('Gemini reported totals reconcile input, cached, visible, and reasoning tokens',()=>{
  const u=normalizeUsage({promptTokenCount:100,cachedContentTokenCount:50,candidatesTokenCount:24,thoughtsTokenCount:13,totalTokenCount:137});
  assert.deepEqual(u,{input:100,visible:24,thinking:13,cached:50,total:137,exact:true});
  assert.equal(normalizeUsage({promptTokenCount:100,candidatesTokenCount:24,thoughtsTokenCount:13,totalTokenCount:124}).exact,false);
  assert.equal(normalizeUsage(undefined).exact,false);
});

test('stream uses the terminal cumulative totals once, and records each attempted model',async()=>{
  const attempts=[];
  const outcome=await streamStudyContent({...args,startAttempt: async ({kind,model})=> result=>attempts.push({kind,model,...result})},
    {...controls,fetcher:async url=>url.includes('3.8-flash')
      ? new Response(null,{status:503})
      : new Response(packet({usageMetadata:{promptTokenCount:100,totalTokenCount:100},
          candidates:[{content:{parts:[{text:'{"answer":1}'}]}}]})
        +packet({usageMetadata:{promptTokenCount:100,candidatesTokenCount:20,thoughtsTokenCount:5,totalTokenCount:125},
          candidates:[{finishReason:'STOP'}]}))
    });
  assert.equal(outcome.model,'gemini-3.5-flash-lite');
  assert.deepEqual(attempts.map(item=>[item.kind,item.status,item.http]),[['primary','failed',503],['fallback','success',200]]);
  assert.equal(normalizeUsage(attempts[1].usage).total,125);
  assert.equal(normalizeUsage(attempts[0].usage).exact,false);
});

test('an explicit fallback pause makes one attempt, and quota errors never fall back',async()=>{
  for(const [status,fallback] of [[503,false],[429,'gemini-3.5-flash-lite']]){
    let calls=0;
    await assert.rejects(streamStudyContent({...args,fallback},{...controls,fetcher:async()=>{calls++;return new Response(null,{status});}}));
    assert.equal(calls,1);
  }
});

test('benchmark diagnostics distinguish pre-headers, thought-only and post-text timeouts', async () => {
  for (const [phase, parts] of [
    ['before-headers', null],
    ['before-visible-text', [{ thought: true, text: 'Hidden reasoning' }]],
    ['before-completion', [{ text: '{"answer":' }]],
  ]) {
    const observations = [];
    const fetcher = async (_url, { signal }) => {
      if (!parts) return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      return new Response(new ReadableStream({
        start(controller) {
          const event = packet({ candidates: [{ content: { parts } }] });
          controller.enqueue(new TextEncoder().encode(event));
        },
      }));
    };
    await assert.rejects(streamStudyContent({ ...args, fallback: false }, {
      ...controls, fetcher, limits: { first: 25, primary: 55, combined: 55 },
      observe: outcome => observations.push(outcome),
    }), { kind: 'TIMEOUT' });
    assert.equal(observations.length, 1);
    const [observation] = observations;
    assert.equal(observation.timeoutPhase, phase);
    assert.equal(observation.http, parts ? 200 : null);
    assert.equal(observation.firstEventMs !== undefined, !!parts);
    assert.equal(observation.firstMs !== undefined, phase === 'before-completion');
  }
});

test('Flash transport comparison sends identical settings and records only safe diagnostics', async () => {
  const payload = { candidates: [{ finishReason: 'STOP', content: { parts: [
    { thought: true, text: 'Excluded thinking' }, { text: '{"cash":740,"assetsChange":0}' },
  ] } }], usageMetadata: { promptTokenCount: 44, candidatesTokenCount: 12, thoughtsTokenCount: 3, totalTokenCount: 59 } };
  const requests = [];
  const observations = [];
  for (const transport of ['stream', 'unary']) {
    const result = await streamStudyContent({ ...args, fallback: false, maxOutputTokens: 2000 }, {
      ...controls, transport, observe: item => observations.push(item),
      fetcher: async (url, init) => {
        requests.push({ url, body: init.body });
        assert.equal(init.headers['x-goog-api-key'], 'synthetic-key');
        return new Response(transport === 'stream' ? packet(payload) : JSON.stringify(payload));
      },
    });
    assert.deepEqual(JSON.parse(result.text), { cash: 740, assetsChange: 0 });
  }
  assert.match(requests[0].url, /:streamGenerateContent\?alt=sse$/);
  assert.match(requests[1].url, /:generateContent$/);
  assert.equal(requests[0].body, requests[1].body);
  assert.equal(JSON.parse(requests[0].body).generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  for (const item of observations) {
    assert.equal(item.http, 200);
    assert.equal(normalizeUsage(item.usage).total, 59);
    assert.ok(item.headersMs <= item.firstEventMs && item.firstEventMs <= item.latency);
    assert.doesNotMatch(JSON.stringify(item), /synthetic-key|Excluded thinking|cash/);
  }
});

test('unavailable or quota-limited models fail gracefully without a retry on permanent errors', async () => {
  for (const [status, transport] of [[404, 'stream'], [429, 'stream'], [503, 'unary']]) {
    let calls = 0;
    const observations = [];
    await assert.rejects(streamStudyContent(args, {
      ...controls, transport, observe: item => observations.push(item),
      fetcher: async () => {
        calls++;
        return new Response('synthetic-key details must stay private', { status });
      },
    }), { kind: 'HTTP', status });
    assert.equal(calls, 1);
    assert.equal(observations[0].http, status);
    assert.equal(observations[0].usage, undefined);
    assert.doesNotMatch(JSON.stringify(observations), /synthetic-key/);
  }
});
