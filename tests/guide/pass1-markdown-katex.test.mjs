import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeMathDelimiters, hasMathContent } from '../../src/lib/markdown/math-normalize.ts';
import { normalizeLegacyTeachingOutput } from '../../src/lib/markdown/legacy-teaching-normalize.ts';

test('exact regression formulas normalize safely into KaTeX delimiters', () => {
  const formulas = [
    '\\begin{bmatrix}10&20&30\\\\15&10&25\\end{bmatrix}',
    '$\\int_a^b [f(x)-g(x)]\\,dx$',
    '$\\mathbb{R}$',
    '$\\quad(a \\neq 0)$',
    '$\\text{Area}$',
  ];

  // Bare bmatrix gets wrapped in $$...$$
  const matrixOut = normalizeMathDelimiters(formulas[0]);
  assert.match(matrixOut, /\$\$\s*\\begin\{bmatrix\}10&20&30\\\\15&10&25\\end\{bmatrix\}\s*\$\$/);
  assert.equal(hasMathContent(formulas[0]), true);

  // Valid inline formulas keep backslashes completely intact
  for (const f of formulas.slice(1)) {
    const out = normalizeMathDelimiters(f);
    assert.equal(out, f);
    assert.equal(hasMathContent(out), true);
  }

  // \[...\] and \(...\) convert to $$...$$ and $...$
  assert.equal(normalizeMathDelimiters('\\(x^2 + 1\\)'), '$x^2 + 1$');
  assert.match(normalizeMathDelimiters('\\[\\int_a^b f(x)\\,dx\\]'), /\$\$\s*\\int_a\^b f\(x\)\\,dx\s*\$\$/);
});

test('legacy teaching JSON converts to clean Markdown preserving LaTeX commands', () => {
  const legacy = JSON.stringify({
    title: 'Integral Calculus: Area Between Curves',
    content: [
      {
        heading: 'Intuition',
        body: 'Subtract the lower curve from the upper curve.\\n\\nFormula: $$\\int_a^b [f(x)-g(x)]\\,dx$$',
      },
    ],
  });
  const md = normalizeLegacyTeachingOutput(legacy);
  assert.match(md, /^## Integral Calculus: Area Between Curves/m);
  assert.match(md, /### Intuition/);
  assert.match(md, /\\int_a\^b/);
  assert.doesNotMatch(md, /"heading"/);
  assert.doesNotMatch(md, /"body"/);
  assert.doesNotMatch(md, /\\n\\n/);
});

test('normal markdown with math braces is never mutated by legacy JSON parser', () => {
  const math = 'Set: $\\{x \\in \\mathbb{R} : x \\neq 0\\}$ and $\\text{Area}$.';
  assert.equal(normalizeLegacyTeachingOutput(math), math);
});
