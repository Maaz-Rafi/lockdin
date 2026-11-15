import { academicFixtures } from '../src/lib/ai/academic-fixtures.ts';
import { normalizeUsage } from '../src/lib/ai/usage.mjs';
import { buildStudyRequest } from '../src/lib/gemini/request.mjs';

const model = 'gemini-3.8-flash';
const fixture = academicFixtures.find(item => item.id === 'accounting-reasoning');
const firstAnswerDeadlineMs = 18000;
const buildRequest = apiKey => buildStudyRequest({
  apiKey, model, prompt: fixture.prompt, studio: true, maxOutputTokens: 2000, thinkingLevel: 'LOW',
});

function readKey() {
  if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal.');
  process.stderr.write('Paste the existing Free Tier Gemini API key and press Enter. Input is hidden. ');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise(resolve => {
    let value = '';
    const finish = result => {
      process.stdin.off('data', handleInput);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stderr.write('\n');
      resolve(result);
    };
    const handleInput = buffer => {
      for (const char of buffer.toString('utf8')) {
        if (char === '\x03' || char === '\x1b') return finish('');
        if (char === '\r' || char === '\n') return finish(value.trim());
        if (char === '\x7f' || char === '\b') value = value.slice(0, -1);
        else if (value.length < 512) value += char;
      }
    };
    process.stdin.on('data', handleInput);
  });
}

const knownErrors = new Set(['INVALID_ARGUMENT', 'FAILED_PRECONDITION', 'PERMISSION_DENIED', 'UNAUTHENTICATED',
  'NOT_FOUND', 'RESOURCE_EXHAUSTED', 'INTERNAL', 'UNAVAILABLE', 'DEADLINE_EXCEEDED', 'API_KEY_INVALID',
  'API_KEY_EXPIRED', 'API_KEY_NOT_FOUND', 'RATE_LIMIT_EXCEEDED', 'QUOTA_EXCEEDED']);
const networkErrors = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET']);
const finishReasons = new Set(['STOP', 'MAX_TOKENS', 'SAFETY', 'RECITATION', 'LANGUAGE', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'OTHER']);
const elapsed = start => Math.round(performance.now() - start);

async function run(apiKey) {
  const request = buildRequest(apiKey);
  const signal = AbortSignal.timeout(firstAnswerDeadlineMs);
  const started = performance.now();
  const report = {
    model, transport: 'non-streaming', firstAnswerDeadlineMs,
    httpStatus: null, headersMs: null, firstAnswerMs: null, usage: null, stage: 'waiting-for-headers',
  };
  try {
    const response = await fetch(request.url, { ...request.init, signal });
    report.headersMs = elapsed(started);
    report.httpStatus = response.status;
    report.stage = 'reading-response-body';
    const data = await response.json();
    const usage = normalizeUsage(data.usageMetadata);
    if (usage.exact) report.usage = usage;
    if (!response.ok) {
      report.stage = 'provider-error';
      report.providerStatus = knownErrors.has(data.error?.status) ? data.error.status : 'UNCLASSIFIED';
      report.providerReasons = Array.isArray(data.error?.details)
        ? [...new Set(data.error.details.map(detail => detail?.reason).filter(reason => knownErrors.has(reason)))]
        : [];
      return report;
    }
    const candidate = data.candidates?.[0];
    const answer = candidate?.content?.parts?.filter(part => !part.thought && typeof part.text === 'string')
      .map(part => part.text).join('').trim();
    report.finishReason = finishReasons.has(candidate?.finishReason) ? candidate.finishReason : null;
    report.stage = answer ? 'answer-received' : 'no-visible-answer';
    if (answer) {
      report.firstAnswerMs = elapsed(started);
      report.answer = answer.replaceAll(apiKey, '[redacted]').replace(/AIza[a-zA-Z0-9_-]{20,}/g, '[redacted]').slice(0, 2000);
    }
  } catch (error) {
    const code = error?.cause?.code ?? error?.code;
    report.failure = signal.aborted ? 'TIMEOUT' : error instanceof SyntaxError ? 'INVALID_JSON' : 'NETWORK';
    if (networkErrors.has(code)) report.networkCode = code;
  } finally {
    report.totalMs = elapsed(started);
  }
  return report;
}

if (process.argv.includes('--dry-run')) {
  const { url, init } = buildRequest('synthetic-test');
  console.log(JSON.stringify({ url, body: JSON.parse(init.body), firstAnswerDeadlineMs }, null, 2));
} else {
  try {
    const key = await readKey();
    if (!key || !/^[\x21-\x7e]+$/.test(key)) {
      process.stderr.write('No valid key entered. No request was sent.\n');
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(await run(key), null, 2));
    }
  } catch {
    process.stderr.write('The local diagnostic could not start.\n');
    process.exitCode = 1;
  }
}
