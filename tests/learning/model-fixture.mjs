// Imported only by the explicitly spawned test Next.js process. No production code uses this file.
if (process.env.LOCKDIN_MODEL_FIXTURE !== 'enabled')
  throw new Error('Model fixture is test-only.');
const original = globalThis.fetch;
let packQuotaReturned = false;
let initialPackFailures = 0;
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
  const prompt = body.contents?.[0]?.parts?.[0]?.text || '';
  if (prompt.startsWith('Grade these written practice answers')) {
    const input=JSON.parse(prompt.slice(prompt.indexOf('\n')+1));
    for (const question of input.questions) {
      if (question.text==='Explain the effect of buying equipment for cash.' &&
          (question.model!=='Debit Equipment and credit Cash. Total assets stay unchanged.' ||
           question.criteria!=='Rescue rubric fixture: ten marks for the entries and ten for the effect on total assets.')) {
        return Response.json({}, {status:400});
      }
    }
    const text=JSON.stringify({questions:input.questions.map(q=>({id:q.id,marks:q.marks,feedback:'Clear explanation.',
      deductions:'No deductions.',improved:'Add an illustrative example.',revision:'Practise applying this idea.'}))});
    return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text}]},finishReason:'STOP'}]})+'\n\n');
  }
  if (prompt.startsWith('Create exactly ') && prompt.includes('Required distribution:')) {
    if (prompt.includes('Battle Fixture Quota')) return Response.json({}, {status:429});
    if (prompt.includes('Battle Fixture Outage')) return Response.json({}, {status:503});
    if (prompt.includes('Battle Fixture Repair') && !prompt.includes('The previous set failed validation')) {
      return new Response('data: {"candidates":[{"content":{"parts":[{"text":"broken JSON"}]},"finishReason":"STOP"}]}\n\n');
    }
    if (prompt.includes('Fixture Quota') && !packQuotaReturned) {
      packQuotaReturned = true;
      return Response.json({}, { status: 429 });
    }
    const scopes = [...prompt.matchAll(/: (\d+) questions, cite only these labels: (\[S\d+\])/g)];
    const questions = scopes.flatMap(([, count, citation], chapter) => {
      const passage = prompt.split('\n').find(line => line.startsWith(citation + ' ')).slice(citation.length + 1);
      return Array.from({ length:Number(count) }, (_,index) => ({
        question: `Which option fits chapter ${chapter + 1}, item ${index + 1}? ${prompt.includes(' — Community norms') ? prompt.match(/\b(easy|medium|hard) multiple-choice/)?.[1] ?? '' : ''}`.trim(),
        options: ['Shared practices', 'A cash ledger', 'A tree species', 'An orbital path'],
        correctIndex: 0, explanation:'The evidence describes shared patterns within a community.',
        citation, general:false, evidenceQuote:passage.split('. ')[0].slice(0,90),
      }));
    });
    return new Response(`data: ${JSON.stringify({ candidates:[{ content:{ parts:[{ text:JSON.stringify({ questions }) }] }, finishReason:'STOP' }] })}\n\n`);
  }
  if (prompt.startsWith('Write original, useful revision material')) {
    if (prompt.includes('STUDY_FIXTURE_PACK_OUTAGE') && prompt.includes('for "What is Anthropology?" only') && initialPackFailures < 2) {
      initialPackFailures++;
      return Response.json({}, { status: 503 });
    }
    if (prompt.includes('STUDY_FIXTURE_PACK_QUOTA') && prompt.includes('Social Stratification') && !packQuotaReturned) {
      packQuotaReturned = true;
      return Response.json({}, { status: 429, headers: { 'Retry-After': '60' } });
    }
    const target = Number(prompt.match(/Target (\d+) words/)?.[1]);
    const short = target === 500 && prompt.includes('What is Anthropology?') && !prompt.includes('Expand these notes');
    const words = short ? 379 : target;
    const citation = prompt.includes('STUDY_FIXTURE_PACK_QUOTA') && prompt.includes('for "Social Stratification" only')
      && !prompt.includes('The first response could not be used.') ? '[S99]' : '[S1]';
    const phrase = 'Observe how shared expectations guide everyday practices in social groups';
    const text = JSON.stringify({
      notes: '## Key concepts\n\n' + Array.from({ length: Math.ceil(words / 10) }, () => phrase).join(' ').split(' ').slice(0, words - 2).join(' ') + '. ' + citation,
      gap: '',
    });
    return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] })}\n\n`);
  }
  if (prompt.includes('STUDY_FIXTURE_STALL'))
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, 1600);
      init.signal?.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(init.signal.reason);
      }, { once: true });
    });
  let result =
    'A balance sheet connects business resources with the creditors and owners who finance them.';
  if (prompt.includes('Return valid JSON')) {
    let content = {
      title: 'Test study notes',
      notes_markdown:
        '## Main idea\n\nConnect business resources to their financing. [S1]',
    };
    if (prompt.includes('"insufficientEvidence"'))
      content = {
        answer: 'A balance sheet connects business resources with the creditors and owners who finance them. [S1]',
        insufficientEvidence: false,
        suggestedQuestions: ['What is an asset?'],
      };
    if (prompt.includes('Compare concepts in a table of 100 words') && prompt.includes('deliver the requested format directly'))
      content.answer = '| Concept | Function |\n| --- | --- |\n| Social norms | Structure shared practices [S1] |';
    if (prompt.includes('STUDY_FIXTURE_BAD_CITATION')) content.answer = 'Made up [S99]';
    if (prompt.includes('STUDY_FIXTURE_UNSUPPORTED')) {
      content.answer = 'There is no source evidence.';
      content.insufficientEvidence = true;
    }
    if (prompt.includes('What are the important topics in chapter 1?'))
      content.answer = '1. Social norms are worth reviewing because they structure shared practice. [S1]';
    if (prompt.includes('What is a black hole?')) {
      content.answer = '';
      content.insufficientEvidence = true;
      content.generalAnswer = 'A black hole is a region where gravity prevents light from escaping.';
    }
    const count = Number(prompt.match(/Generate exactly (\d+) distinct questions/)?.[1]);
    if (count) content = { answer: '', insufficientEvidence: false, quiz: Array.from({ length: count }, (_, i) => ({
      question: `Which example illustrates a shared norm? Item ${i + 1}`, options: ['A customary greeting', 'A random noise', 'A rock', 'A cloud'],
      correctIndex: 0, explanation: 'A greeting can express shared expectations.', citation: '[S1]', general: false,
    })) };
    if (prompt.includes('Generate exam practice questions grouped by topic')) content = {
      answer: '', insufficientEvidence: false, practice: [{
        topic: 'Social norms', reason: 'This concept helps explain how groups coordinate.',
        question: 'Describe how norms structure group behavior.', answer: 'Explain expectations and provide one example.', citation: '[S1]',
      }],
    };
    if (prompt.includes('STUDY_FIXTURE_LAST_PAGE')) {
      const match = prompt.match(/\[(S\d+)\][^\n]+\(page 9\)/);
      content.answer = match ? `The final concept explains social adaptation. [${match[1]}]` : 'Missing later coverage.';
    }
    if (prompt.includes('flashcards'))
      content = {
        title: 'Test Flashcards',
        flashcards: [
          {
            id: '1',
            question: 'What connects resources and finance?',
            answer: 'The accounting equation.',
            key_principle: 'Balance',
            citation: '[S1]',
          },
        ],
      };
    else if (prompt.includes('revision_summary'))
      content = {
        title: 'Test Revision',
        revision_summary: {
          core_concept: 'Balance [S1]',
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
            solution: 'Explain the economic benefit. [S1]',
          },
        ],
      };
    else if (prompt.includes('plain_explanation'))
      content = {
        title: 'Test Explanation',
        plain_explanation: {
          headline: 'Connect the pieces',
          simple_analogy: 'Resources are financed by claims. [S1]',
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
          final_summary: 'Both sides agree. [S1]',
        },
      };
    result = JSON.stringify(content);
  }
  const payload = {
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
  };
  if (url.includes(':streamGenerateContent'))
    return new Response(`data: ${JSON.stringify(payload)}\n\n`, {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  return Response.json(payload);
};
