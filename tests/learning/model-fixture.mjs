// Imported only by the explicitly spawned test Next.js process. No production code uses this file.
if (process.env.LOCKDIN_MODEL_FIXTURE !== 'enabled')
  throw new Error('Model fixture is test-only.');
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (!url.startsWith('https://generativelanguage.googleapis.com/'))
    return original(input, init);
  const body = JSON.parse(init?.body || '{}');
  const prompt = JSON.stringify(body);
  let result =
    'A balance sheet connects business resources with the creditors and owners who finance them.';
  if (prompt.includes('Return valid JSON')) {
    let content = {
      title: 'Test study notes',
      notes_markdown:
        '## Main idea\n\nConnect business resources to their financing.',
    };
    if (prompt.includes('flashcards'))
      content = {
        title: 'Test Flashcards',
        flashcards: [
          {
            id: '1',
            question: 'What connects resources and finance?',
            answer: 'The accounting equation.',
            key_principle: 'Balance',
            citation: 'Accounting, p. 1',
          },
        ],
      };
    else if (prompt.includes('revision_summary'))
      content = {
        title: 'Test Revision',
        revision_summary: {
          core_concept: 'Balance',
          definitions: [{ term: 'Asset', definition: 'An economic resource.' }],
          top_traps: ['Do not confuse cash with profit.'],
        },
      };
    else if (prompt.includes('practice_questions'))
      content = {
        title: 'Test Questions',
        practice_questions: [
          {
            id: '1',
            question: 'Explain an asset.',
            marking_scheme: ['Identify a resource'],
            solution: 'Explain the economic benefit.',
          },
        ],
      };
    else if (prompt.includes('plain_explanation'))
      content = {
        title: 'Test Explanation',
        plain_explanation: {
          headline: 'Connect the pieces',
          simple_analogy: 'Resources are financed by claims.',
          key_takeaways: ['Track both sides.'],
        },
      };
    else if (prompt.includes('problem_solution'))
      content = {
        title: 'Test Solver',
        problem_solution: {
          title: 'Balance',
          problem_statement: 'Identify the claims.',
          steps: [
            {
              step_number: 1,
              instruction: 'Identify the resources',
              rationale: 'Separate assets from claims.',
              output: 'A balanced equation',
            },
          ],
          final_summary: 'Both sides agree.',
        },
      };
    result = JSON.stringify(content);
  }
  return Response.json({
    candidates: [
      {
        content: { parts: [{ text: result }], role: 'model' },
        finishReason: 'STOP',
        index: 0,
      },
    ],
    usageMetadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 10,
      totalTokenCount: 20,
    },
  });
};
