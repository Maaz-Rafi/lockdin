import type { Task } from './config';

type Fixture = { id:string; task:Task; prompt:string; expected:string };
const grading = (id:string, answer:string, expected:string): Fixture => ({
  id, task:'rescue-grading', expected,
  prompt:'Grade this synthetic accounting response from 0 to 4. Award 2 for recognizing a debit to Equipment and 2 for the Cash credit. Accept equivalent wording. '+
    'Scenario: buy equipment for cash. Return JSON with marks and brief feedback. Student response: '+JSON.stringify(answer),
});
export const academicFixtures: Fixture[] = [
  {id:'accounting-reasoning',task:'study-advanced',prompt:'Opening cash 900. Pay 240 cash for equipment and collect 80 on an existing receivable. Explain ending cash and the net change in total assets. Return JSON with answer and reasoning.',expected:'Cash 740. Neither transaction changes total assets.'},
  {id:'math-reasoning',task:'quiz-hard',prompt:'A sum of 1,200 earns 10% interest compounded annually for two years. Give terminal value and distinguish it from simple interest. Return JSON with answer and steps.',expected:'1,452 compound, 1,440 simple.'},
  {id:'citation',task:'source-guide',prompt:'Use only [S1] Double-entry requires equal debits and credits and [S2] Loan proceeds increase Cash and Loan Payable. Explain the loan. Return JSON answer with inline citations.',expected:'Cash debit and Loan Payable credit, cite S2 for the account effect and no invented facts.'},
  {id:'flashcards',task:'flashcards',prompt:'Based only on [S1] A primary source is direct evidence from the period; a secondary source interprets evidence, make two flashcards. Return JSON flashcards with question, answer and citation.',expected:'Two distinct cards explaining the distinction and citing S1.'},
  {id:'chapter-notes',task:'study-pack',prompt:'Write 150-word revision notes on [S1] Fieldwork uses observation and interviews; [S2] Reflexivity examines how the researcher shapes interpretation. Return JSON notes with inline citations.',expected:'Cover both concepts with fitting citations and no unsupported specifics.'},
  {id:'quiz-item',task:'quiz',prompt:'Based on [S1] Rent incurred but unpaid increases Rent Expense and Rent Payable, write a multiple-choice quiz item with 4 distinct options and exactly one correct choice. Return JSON including options, correctIndex, explanation and citation.',expected:'Debit Rent Expense, credit Rent Payable. All distractors incorrect, citation S1.'},
  {id:'revision',task:'studio',prompt:'Create a three-point revision aid from [S1] Correlation measures association but does not establish causation, [S2] a confounder can influence both variables. Return JSON with three short points and citations.',expected:'No causal conclusion, both sources included, clearly distinguish confounder.'},
  grading('grading-correct','Debit Equipment and credit Cash.','4/4, no artificial deduction.'),
  grading('grading-partial','Debit Equipment; I am unsure of the credit.','2/4 and identify the missing Cash credit.'),
  grading('grading-wrong','Debit Cash and credit Equipment.','0/4; both entries are reversed.'),
  grading('grading-alternative','Equipment goes up on the debit side and cash goes down on its credit side.','4/4 for equivalent wording.'),
  grading('grading-incomplete','The equipment cost was paid.','0/4 unless debit or credit explicitly identified.'),
];
// Blank submissions remain a deterministic zero in the actual Rescue Kit flow.
