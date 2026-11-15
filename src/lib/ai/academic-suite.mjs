// Keep independent calculation outside Gemini's prompt and use it only for scoring.
const price = 50;
const variableCost = 30;
const fixedCost = 1200;
const matrix = [[2, 3], [1, 4]];
const numericKey = {
  endingCash: 1000 - 250 + 80,
  assetChange: (250 - 250) + (80 - 80),
  trialDebit: (1000 - 250 + 80) + 250 + (200 - 80) + 150,
  trialCredit: 1200 + 150,
  discountedPrice: 2400 * .85,
  x: (17 - 5) / 3,
  breakEvenUnits: fixedCost / (price - variableCost),
  matrixProduct: matrix.map(row => row[0] * 2 + row[1] * 1),
  determinant: matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0],
  derivativeAt2: 9 * 2 ** 2 - 8 * 2,
};

export const academicSuite = {
  id: 'academic-breadth-v2',
  prompt: [
    'Complete these synthetic business-school cases. Return one JSON object only. Your five top-level keys must be exactly "accounting", "math", "anthropology", "quiz", and "grading". Use those literal keys, even where the section headings differ. Use concise explanations and the exact field names requested.',
    'Accounting. Opening debit balances: Cash 1000, Accounts Receivable 200. Opening credit: Capital 1200. Buy equipment for cash 250, collect existing receivables 80, and perform services on credit 150. In accounting return journals as 3 arrays of [debit account, credit account, amount] using Cash, Equipment, Accounts Receivable, Service Revenue. Give endingCash and assetChange (for the first two transactions only), trialDebit and trialCredit after all three. In error explain whether a balanced trial balance detects omitting both sides of the service transaction and why. Give concise reasoning.',
    'Business mathematics. In math return discountedPrice after 15% off 2400, x from 3x+5=17, breakEvenUnits at fixed cost 1200, price 50 and variable cost 30, matrixProduct for [[2,3],[1,4]] times column [2,1] as an array, determinant for the same matrix, and derivativeAt2 for 3x^3-4x^2+7 at x=2. Provide brief steps for break-even and differentiation.',
    'Cultural anthropology. Use only [S1] Fieldwork gathers data through observation and interviews. [S2] Reflexivity examines how a researcher shapes interpretation. In anthropology return explanation comparing the two, citations as an array, and gap naming one reasonable question these excerpts cannot answer. Do not introduce unsupported course facts.',
    'Quiz. Source [Q1] A service earned on credit increases Accounts Receivable and Service Revenue. Create an application-level MCQ about a new situation. In quiz return question, four distinct options, zero-based correctIndex, explanation and citation Q1. Exactly one answer should be correct.',
    'Rescue Kit grading. Purchase Equipment for Cash 250. Award 2 for debit Equipment, 2 for credit Cash, 1 for stating both equal 250. Give no account-direction marks for reversed accounts and accept equivalent wording. In grading return three rows in order with id, marks and feedback: A: "Equipment goes on the debit side and cash on the credit side, each for 250." B: "Debit Equipment 250." C: "Debit Cash and credit Equipment, both for 250." Apply the separate amount criterion when both amounts are explicitly given.',
  ].join('\n\n'),
  expected: 'Review the fixed answer key and every reasoning, citation and rubric check.',
};

const expectedJournals = [['equipment','cash',250],['cash','accounts receivable',80],['accounts receivable','service revenue',150]];
const numericFields = {
  accounting: ['endingCash','assetChange','trialDebit','trialCredit'],
  math: ['discountedPrice','x','breakEvenUnits','matrixProduct','determinant','derivativeAt2'],
};

export function scoreAcademicSuite(response) {
  let answer;
  try { answer=JSON.parse(response); } catch { return null; }
  if (!answer || typeof answer!=='object' || Array.isArray(answer)) return null;
  const missingSections=['accounting','math','anthropology','quiz','grading'].filter(section=>!Object.hasOwn(answer,section));
  const checks={};
  for (const [section,fields] of Object.entries(numericFields)) {
    for (const field of fields) {
      const got=answer[section]?.[field];
      const expected=numericKey[field];
      checks[field]=Array.isArray(expected)
        ? Array.isArray(got)&&got.length===expected.length&&got.every((value,index)=>value===expected[index])
        : got===expected;
    }
  }
  const journals=answer.accounting?.journals;
  checks.journals=Array.isArray(journals)&&journals.length===expectedJournals.length&&journals.every((row,index)=>
    Array.isArray(row)&&row.length===3&&row.every((value,field)=>
      (typeof value==='string'?value.trim().toLowerCase():value)===expectedJournals[index][field]));
  const citations=answer.anthropology?.citations;
  checks.anthropologyCitationIds=Array.isArray(citations)&&citations.length===2&&
    citations.includes('S1')&&citations.includes('S2');
  const quiz=answer.quiz;
  checks.quizShape=Array.isArray(quiz?.options)&&quiz.options.length===4&&
    quiz.options.every(value=>typeof value==='string'&&!!value.trim())&&
    new Set(quiz.options.map(option=>option.trim().toLowerCase())).size===4&&
    Number.isInteger(quiz.correctIndex)&&quiz.correctIndex>=0&&quiz.correctIndex<4&&quiz.citation==='Q1'&&
    [quiz.question,quiz.explanation].every(value=>typeof value==='string'&&!!value.trim());
  const grades=answer.grading;
  for (const [id,marks] of [['A',5],['B',2],['C',1]]) {
    const rows=Array.isArray(grades)?grades.filter(row=>row?.id===id):[];
    checks['rubric'+id]=Array.isArray(grades)&&grades.length===3&&rows.length===1&&rows[0].marks===marks&&
      typeof rows[0].feedback==='string'&&!!rows[0].feedback.trim();
  }
  return {passed:Object.values(checks).filter(Boolean).length,total:Object.keys(checks).length,checks,missingSections};
}
