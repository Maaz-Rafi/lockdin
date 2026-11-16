import { academicSuite, scoreAcademicSuite } from './academic-suite.mjs';
import { schemaFromExample } from './openai-responses.mjs';

const [, accounting, math, , , rubric] = academicSuite.prompt.split('\n\n');
const cases = {
  'luna-pdf': {
    title: 'Luna · cited PDF study answer', model: 'gpt-6-luna', task: 'study-basic', output: 300, ceiling: .08,
    prompt: 'Use this excerpt from the synthetic accounting.pdf, page 1, source [P1]: “Equity represents the owners residual interest after subtracting obligations from resources.” In JSON return answer, citation, and page. What remains for owners after obligations are deducted? Cite only P1 and its page.',
    sample: { answer:'', citation:'', page:0 },
    expected: 'Equity is the owners’ residual interest after liabilities are deducted. Open accounting.pdf at page 1 to verify P1.',
  },
  'luna-quiz': {
    title: 'Luna · verified quiz', model: 'gpt-6-luna', task: 'quiz', output: 430, ceiling: .30,
    prompt: 'Source [Q1]: Service earned on credit debits Accounts Receivable and credits Service Revenue. Write a multiple-choice application question about which account is debited when a ₹150 service is earned on credit. The four options should each name a distinct account. Return JSON with question, options, correctIndex (zero based), explanation and citation.',
    sample: { question:'', options:[''], correctIndex:0, explanation:'', citation:'' },
    expected: 'Accounts Receivable is the single correct option. Four distinct options, accurate explanation and citation Q1.',
  },
  'terra-numerical': {
    title: 'Terra · Accounting and Business Mathematics', model: 'gpt-6.1-terra', task: 'study-advanced', output: 700, ceiling: .80,
    prompt: `Return JSON with two objects, accounting and math. Give brief reasoning. ${accounting}\n${math}`,
    sample: { accounting:{journals:[['']],endingCash:0,assetChange:0,trialDebit:0,trialCredit:0,error:'',reasoning:''},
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
  if (id === 'terra-numerical') schema.properties.accounting.properties.journals.items.items.type=['string','number'];
  return { ...fixture, schema };
}

export function checkOpenAIAcademicCase(id,text) {
  let answer;
  try { answer=JSON.parse(text); } catch { return null; }
  if (!answer || typeof answer!=='object' || Array.isArray(answer)) return null;
  const suite = scoreAcademicSuite(text);
  let checks;
  if (id === 'luna-pdf') checks={ citation:answer.citation==='P1'&&answer.page===1,
    answer:typeof answer.answer==='string'&&/equity/i.test(answer.answer)&&/liabilit|obligation/i.test(answer.answer) };
  else if (id === 'luna-quiz') {
    const option=answer.options?.[answer.correctIndex];
    checks={ shape:scoreAcademicSuite(JSON.stringify({quiz:answer})).checks.quizShape,
      key:typeof option==='string'&&option.trim().toLowerCase()==='accounts receivable' };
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
