/** Turns the ledger's rows into the lines Admin reads: one per kind of work, and one per AI service. */
const WORK = [
  ['AI Tutor: writing lessons', /^tutor-(points|syllabus|plan|write|questions|check|more|punch)$/],
  ['AI Tutor: web searches', /^tutor-web$/],
  ['AI Tutor: pictures', /^tutor-picture$/],
  ['AI Tutor: Lockie’s voice', /^tutor-voice$/],
  ['AI Tutor: trying lessons as Admin', /^tutor-(mark|doubt|doubt-web)$/],
  ['Explain the PPT', /^explain-document$/],
  ['Reading question files', /^question-import$/],
  ['Quiz and battle questions', /^(admin-questions|battle|battle-hard|quiz|quiz-hard)$/],
];
const SERVICE = [
  ['OpenAI Luna (writing)', /^gpt-6-luna$/], ['OpenAI Terra (Explain the PPT)', /^gpt-6\.1-terra$/], ['OpenAI web search', /^gpt-web-search$/],
  ['OpenAI pictures', /^gpt-image/], ['DeepInfra voice', /^kokoro/],
];
const nameOf = (list, value, other) => list.find(([, match]) => match.test(value))?.[0] ?? other;
const numeric = (value) => Number(value) || 0;

/** Searches and spoken letters sit in the input column of their own rows, but they are not tokens. */
const unitOf = (model) => (model === 'gpt-web-search' ? 'searches' : model.startsWith('kokoro') ? 'letters' : 'tokens');

const empty = (name) => ({ name, calls: 0, failed: 0, input: 0, output: 0, searches: 0, letters: 0, inr: 0 });
function add(line, row) {
  const unit = unitOf(row.model);
  line.failed += numeric(row.failed);
  line.inr += numeric(row.inr);
  // A search happens inside a writing call that is already counted, so it is not a second call.
  if (unit !== 'searches') line.calls += numeric(row.calls);
  if (unit === 'tokens') {
    line.input += numeric(row.input);
    line.output += numeric(row.output);
  } else line[unit] += numeric(row.input);
  return line;
}

export function usageLines(work) {
  const rows = Array.isArray(work) ? work : [];
  const by = (list, key, other) => {
    const lines = new Map();
    for (const row of rows) {
      const name = nameOf(list, String(row[key]), other);
      lines.set(name, add(lines.get(name) ?? empty(name), row));
    }
    return [...lines.values()].sort((a, b) => b.inr - a.inr);
  };
  return {
    total: rows.reduce((line, row) => add(line, row), empty('Total')),
    work: by(WORK, 'task', 'Tests and other'),
    services: by(SERVICE, 'model', 'Other OpenAI models'),
    guessed: rows.reduce((sum, row) => sum + numeric(row.guessed), 0),
  };
}
