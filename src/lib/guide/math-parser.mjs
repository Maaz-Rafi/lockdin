/**
 * Safe, zero-dependency recursive-descent mathematical expression parser & evaluator.
 * Never uses eval() or Function().
 */

const CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS = {
  sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)),
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  ln: (x) => (x <= 0 ? NaN : Math.log(x)),
  log: (x) => (x <= 0 ? NaN : Math.log10(x)),
};

function tokenize(expr) {
  let clean = String(expr || '')
    .trim()
    .replace(/−|–/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/^\s*(?:₹|\$|rs\.?)\s*/i, '')
    .replace(/\s*(?:units?|marks?|rs|inr)\s*$/i, '');

  const isPercent = clean.endsWith('%');
  if (isPercent) {
    clean = clean.slice(0, -1).trim();
  }

  const tokens = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = ch;
      i += 1;
      while (i < clean.length && /[0-9.]/.test(clean[i])) {
        num += clean[i];
        i += 1;
      }
      const parsed = Number(num);
      if (!Number.isFinite(parsed)) throw new Error('Invalid number');
      tokens.push({ type: 'num', value: parsed });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let ident = ch;
      i += 1;
      while (i < clean.length && /[a-zA-Z0-9_]/.test(clean[i])) {
        ident += clean[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character in expression`);
  }

  return { tokens, isPercent };
}

export function evaluateSafeMathExpression(expr) {
  try {
    const { tokens, isPercent } = tokenize(expr);
    if (!tokens.length) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression() {
    let val = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm() {
    let val = parsePower();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        val = val / right;
      } else {
        val = val * right;
      }
    }
    return val;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'ident') {
      consume();
      if (Object.hasOwn(CONSTANTS, t.value)) return CONSTANTS[t.value];
      if (Object.hasOwn(FUNCTIONS, t.value)) {
        if (peek()?.type !== 'op' || peek().value !== '(') throw new Error('Expected (');
        consume();
        const arg = parseExpression();
        if (peek()?.type !== 'op' || peek().value !== ')') throw new Error('Expected )');
        consume();
        return FUNCTIONS[t.value](arg);
      }
      throw new Error('Unknown identifier');
    }
    if (t.type === 'op' && t.value === '(') {
      consume();
      const inside = parseExpression();
      if (peek()?.type !== 'op' || peek().value !== ')') throw new Error('Unmatched (');
      consume();
      return inside;
    }
    throw new Error('Unexpected token');
  }

    const rawResult = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(rawResult)) return null;
    return isPercent ? rawResult / 100 : rawResult;
  } catch {
    return null;
  }
}

export function evaluateNumericAnswer(studentInput, expectedValue, tolerance = 0.02) {
  try {
    const studentVal = evaluateSafeMathExpression(studentInput);
    const expectedVal =
      typeof expectedValue === 'number'
        ? expectedValue
        : evaluateSafeMathExpression(expectedValue);
    if (studentVal === null || expectedVal === null) {
      return { valid: false, correct: false, studentValue: null };
    }
    const diff = Math.abs(studentVal - expectedVal);
    const allowedTol = Math.max(tolerance, Math.abs(expectedVal) * 0.01);
    const isCorrect = diff <= allowedTol || Math.abs(studentVal * 100 - expectedVal) <= tolerance;
    return {
      valid: true,
      correct: isCorrect,
      studentValue: studentVal,
      expectedValue: expectedVal,
    };
  } catch {
    return { valid: false, correct: false, studentValue: null };
  }
}
