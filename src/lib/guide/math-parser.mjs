/**
 * Safe, zero-dependency recursive-descent mathematical expression parser & evaluator.
 * Supports multi-variable symbolic equivalence sampling, matrices, and vectors.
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
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
};

function tokenize(expr, vars = {}) {
  let clean = String(expr || '')
    .trim()
    .replace(/−|–/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/^\s*(?:₹|\$|rs\.?)\s*/i, '')
    .replace(/\s*(?:units?|marks?|rs|inr)\s*$/i, '');

  const isPercent = /%$/.test(clean);
  if (isPercent) clean = clean.slice(0, -1).trim();

  // Handle implicit multiplication e.g. 2x, 3(x+1), (x+1)(x-1)
  clean = clean
    .replace(/(\d)([a-zA-Z(])/g, '$1*$2')
    .replace(/(\))(\d|[a-zA-Z(])/g, '$1*$2');

  const tokens = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < clean.length && ((clean[i] >= '0' && clean[i] <= '9') || clean[i] === '.')) {
        if (clean[i] === '.') dotCount += 1;
        numStr += clean[i];
        i += 1;
      }
      if (dotCount > 1 || numStr === '.') throw new Error('Invalid number literal');
      tokens.push({ type: 'num', value: Number(numStr) });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      let ident = '';
      while (i < clean.length && /[a-zA-Z0-9_]/.test(clean[i])) {
        ident += clean[i];
        i += 1;
      }
      const lower = ident.toLowerCase();
      if (Object.hasOwn(vars, lower)) {
        tokens.push({ type: 'num', value: Number(vars[lower]) });
      } else {
        tokens.push({ type: 'ident', value: lower });
      }
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error('Unsupported character in expression');
  }

  return { tokens, isPercent };
}

export function evaluateSafeMathExpression(expr, vars = {}) {
  try {
    const normalizedVars = {};
    for (const [k, v] of Object.entries(vars || {})) {
      normalizedVars[k.toLowerCase()] = Number(v);
    }

    const { tokens, isPercent } = tokenize(expr, normalizedVars);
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

/**
 * Checks mathematical equivalence of algebraic expressions or equations
 * (e.g. "x^2 - 5x + 6 = 0" or "(x-2)(x-3)") using multi-point safe evaluation.
 */
export function evaluateSymbolicEquivalence(
  studentInput,
  expectedExpr,
  variables = ['x', 'y'],
  tolerance = 0.001,
) {
  const splitEq = (raw) => {
    const str = String(raw || '').trim();
    if (!str) return null;
    if (str.includes('=')) {
      const parts = str.split('=');
      if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) return null;
      return `(${parts[0]}) - (${parts[1]})`;
    }
    return str;
  };

  const sNorm = splitEq(studentInput);
  const eNorm = splitEq(expectedExpr);
  if (!sNorm || !eNorm) return { valid: false, correct: false };

  const samplePoints = [
    { x: -2.5, y: 1.5, n: 2, t: 1.2 },
    { x: -1.1, y: -2.3, n: 3, t: 0.7 },
    { x: 0.6, y: 2.1, n: 4, t: 2.3 },
    { x: 1.7, y: -0.9, n: 5, t: -1.4 },
    { x: 3.4, y: 0.8, n: 6, t: 3.1 },
  ];

  // If equations (= 0), scaling by non-zero constant preserves roots -> check ratio constancy
  const isEquation = String(studentInput).includes('=') && String(expectedExpr).includes('=');
  let validPoints = 0;
  let ratio = null;

  for (const pt of samplePoints) {
    const varsObj = {};
    for (const v of variables) {
      const key = String(v).toLowerCase();
      varsObj[key] = pt[key] ?? pt.x;
    }
    const sv = evaluateSafeMathExpression(sNorm, varsObj);
    const ev = evaluateSafeMathExpression(eNorm, varsObj);
    if (sv === null || ev === null) continue;
    validPoints += 1;

    if (isEquation) {
      if (Math.abs(ev) <= tolerance) {
        if (Math.abs(sv) > tolerance * 10) return { valid: true, correct: false };
      } else {
        const r = sv / ev;
        if (!Number.isFinite(r) || Math.abs(r) < 1e-6) return { valid: true, correct: false };
        if (ratio === null) ratio = r;
        else if (Math.abs(r - ratio) > Math.max(tolerance, Math.abs(ratio) * 0.01)) {
          return { valid: true, correct: false };
        }
      }
    } else if (Math.abs(sv - ev) > Math.max(tolerance, Math.abs(ev) * 0.01)) {
      return { valid: true, correct: false };
    }
  }

  return {
    valid: validPoints >= 3,
    correct: validPoints >= 3,
  };
}

export function gradeStructuredGridAnswer(studentValue, expectedGrid, tolerance = 0.02) {
  let studentRows = studentValue;
  if (typeof studentValue === 'string') {
    try {
      studentRows = JSON.parse(studentValue);
    } catch {
      return { valid: false, correct: false };
    }
  }
  if (!Array.isArray(studentRows) || !Array.isArray(expectedGrid) || expectedGrid.length === 0) {
    return { valid: false, correct: false };
  }

  const normalizeRow = (row) => (Array.isArray(row) ? row : [row]);
  const eRows = expectedGrid.map(normalizeRow);
  const sRows = studentRows.map(normalizeRow);
  if (sRows.length !== eRows.length) return { valid: true, correct: false };

  for (let r = 0; r < eRows.length; r += 1) {
    if (sRows[r].length !== eRows[r].length) return { valid: true, correct: false };
    for (let c = 0; c < eRows[r].length; c += 1) {
      const check = evaluateNumericAnswer(String(sRows[r][c] ?? ''), String(eRows[r][c] ?? ''), tolerance);
      if (!check.valid || !check.correct) {
        return { valid: check.valid, correct: false };
      }
    }
  }

  return { valid: true, correct: true };
}
