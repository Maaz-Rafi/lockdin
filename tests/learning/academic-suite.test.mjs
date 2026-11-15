import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreAcademicSuite } from '../../src/lib/ai/academic-suite.mjs';

const response = {
  accounting: {
    journals: [['Equipment','Cash',250], ['Cash','Accounts Receivable',80], ['Accounts Receivable','Service Revenue',150]],
    endingCash:830, assetChange:0, trialDebit:1350, trialCredit:1350,
  },
  math: {discountedPrice:2040,x:4,breakEvenUnits:60,matrixProduct:[7,6],determinant:5,derivativeAt2:20},
  anthropology: {citations:['S1','S2']},
  quiz: {question:'Which entry?',options:['A','B','C','D'],correctIndex:0,explanation:'Application of evidence.',citation:'Q1'},
  grading: [{id:'A',marks:5,feedback:'Complete.'},{id:'B',marks:2,feedback:'Cash credit missing.'},{id:'C',marks:1,feedback:'Entries reversed.'}],
};

test('the independent Accounting and Mathematics solutions agree with the scoring keys',()=>{
  const score=scoreAcademicSuite(JSON.stringify(response));
  assert.equal(score.total,16);
  assert.equal(score.passed,16);
  assert.deepEqual(score.missingSections,[]);
});

test('missing canonical JSON sections are reported separately from academic checks',()=>{
  const answer={...response, Accounting:response.accounting};
  delete answer.accounting;
  const score=scoreAcademicSuite(JSON.stringify(answer));
  assert.deepEqual(score.missingSections,['accounting']);
});

test('wrong numbers, invented citations, duplicate options and wrong marks fail their checks',()=>{
  const wrong=structuredClone(response);
  wrong.accounting.assetChange=-250;
  wrong.math.matrixProduct=[6,7];
  wrong.anthropology.citations=['S1','S3'];
  wrong.quiz.options=['A',' a ','C','D'];
  wrong.grading[2].marks=0;
  const score=scoreAcademicSuite(JSON.stringify(wrong));
  assert.equal(score.passed,11);
  assert.deepEqual(Object.keys(score.checks).filter(key=>!score.checks[key]),
    ['assetChange','matrixProduct','anthropologyCitationIds','quizShape','rubricC']);
  assert.equal(scoreAcademicSuite('[]'),null);
  assert.equal(scoreAcademicSuite('not JSON'),null);
});
