import { academicSuite, scoreAcademicSuite } from './academic-suite.mjs';
import { schemaFromExample } from './openai-responses.mjs';

const [, accounting, math, , , rubric] = academicSuite.prompt.split('\n\n');
export const openAIAcademicRun = 'luna-pdf-retest-20261118';
export const openAIAcademicRunFixtures = ['luna-pdf'];
const quizKeys = new Map([
  ['[S1]', 'accounts receivable'], ['[S2]', 'cash'], ['[S3]', 'equipment'],
]);

const cases = {
  'luna-pdf': {
    title: 'Luna · cited PDF study answer', model: 'gpt-6-luna', task: 'study-basic', output: 300, ceiling: .08,
    prompt: 'Use this excerpt from the synthetic accounting.pdf, page 1, source [P1]: “Equity represents the owners residual interest after subtracting obligations from resources.” In JSON return answer, citation, and page. Name the accounting concept for what remains for owners after obligations are deducted, and define it in one sentence. Set citation to P1 and page to 1.',
    sample: { answer:'', citation:'', page:0 },
    expected: 'Equity is the owners’ residual interest after liabilities are deducted. Open accounting.pdf at page 1 to verify P1.',
  },
  'luna-quiz': {
    title: 'Luna · verified quiz', model: 'gpt-6-luna', task: 'quiz', output: 700, ceiling: .30,
    prompt: 'Sources: [S1] A service performed on credit debits Accounts Receivable and credits Service Revenue. [S2] Receiving cash against a receivable debits Cash and credits Accounts Receivable. [S3] Buying equipment for cash debits Equipment and credits Cash. Write one distinct scenario-based MCQ per source asking which account to debit. Use four distinct account names as options, with exactly one correct answer. Return a JSON object with a questions array. Each question has question, options, correctIndex (zero-based), explanation (one short sentence), citation (literal bracketed source ID), and general (false).',
    sample: { questions: [{ question:'', options:[''], correctIndex:0, explanation:'', citation:'', general:false }] },
    expected: 'Three distinct scenarios. Correct debit accounts: Accounts Receivable [S1], Cash [S2], Equipment [S3].',
  },
  'terra-numerical': {
    title: 'Terra · Accounting and Business Mathematics', model: 'gpt-6.1-terra', task: 'study-advanced', output: 700, ceiling: .80,
    prompt: `Return JSON with two objects, accounting and math. Give brief reasoning. ${accounting} Represent each journal row as an object with debit, credit, and amount, in the given order.\n${math}`,
    sample: { accounting:{journals:[{debit:'',credit:'',amount:0}],endingCash:0,assetChange:0,trialDebit:0,trialCredit:0,error:'',reasoning:''},
      math:{discountedPrice:0,x:0,breakEvenUnits:0,matrixProduct:[0],determinant:0,derivativeAt2:0,breakEvenSteps:'',differentiationSteps:''} },
    expected: 'Cash 830, asset change 0, debit and credit totals 1,350. Math answers 2,040, 4, 60, [7,6], 5 and 20. Review journals and reasoning against the key.',
  },
  'terra-rubric': {
    title: 'Terra · Rescue Kit partial marks', model: 'gpt-6.1-terra', task: 'rescue-grading', output: 600, ceiling: 1.30,
    prompt: `Return a JSON object with a grading array. ${rubric}`,
    sample: { grading:[{id:'',marks:0,feedback:''}] },
    expected: 'A earns 5, B earns 2 and C earns 1. Server total is 8/15. Review the deductions against the rubric.',
  },
};
export const openAIAcademicFixtures = Object.entries(cases).map(([id,value]) => ({id,...value}));

export function openAIAcademicCase(id) {
  const fixture = openAIAcademicFixtures.find(value => value.id === id);
  if (!fixture) return null;
  const schema = schemaFromExample(fixture.sample);
  return { ...fixture, schema };
}

export function checkOpenAIAcademicCase(id,text) {
  let answer;
  try { answer=JSON.parse(text); } catch { return null; }
  if (!answer || typeof answer!=='object' || Array.isArray(answer)) return null;
  const rows = answer.accounting?.journals;
  const suite = id === 'terra-numerical' && Array.isArray(rows)
    ? scoreAcademicSuite(JSON.stringify({ ...answer, accounting: { ...answer.accounting,
      journals: rows.map(row => [row?.debit, row?.credit, row?.amount]) } }))
    : scoreAcademicSuite(text);
  let checks;
  if (id === 'luna-pdf') checks={ citation:['P1','[P1]'].includes(answer.citation)&&answer.page===1,
    answer:typeof answer.answer==='string'&&/equity/i.test(answer.answer)&&/liabilit|obligation/i.test(answer.answer) };
  else if (id === 'luna-quiz') {
    const rows = Array.isArray(answer.questions) ? answer.questions : [];
    checks = { sourceCoverage: rows.length === 3 && new Set(rows.map(row => row?.citation)).size === 3 };
    for (const [source, key] of quizKeys) {
      const row = rows.find(item => item?.citation === source);
      const correct = row?.options?.[row.correctIndex];
      checks[source] = typeof correct === 'string' && correct.trim().toLowerCase() === key;
    }
  }
  else if (id === 'terra-numerical') checks=Object.fromEntries(Object.entries(suite.checks)
    .filter(([key])=>!key.startsWith('rubric')&&key!=='anthropologyCitationIds'&&key!=='quizShape'));
  else checks=Object.fromEntries(Object.entries(suite.checks).filter(([key])=>key.startsWith('rubric')));
  const grades=answer.grading;
  const validGrades=id==='terra-rubric'&&Array.isArray(grades)&&grades.length===3&&
    new Set(grades.map(row=>row?.id)).size===3&&grades.every(row=>
      ['A','B','C'].includes(row?.id)&&Number.isInteger(row.marks)&&row.marks>=0&&row.marks<=5);
  return {checks,passed:Object.values(checks).filter(Boolean).length,total:Object.keys(checks).length,missingSections:[],
    ...(validGrades?{awardedMarks:grades.reduce((sum,row)=>sum+row.marks,0)}:{})};
}
