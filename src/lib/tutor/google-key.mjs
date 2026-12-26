/**
 * The Google voice key, read the way people really paste it: with quotes, spaces, invisible paste marks,
 * the variable name in front, or twice in a row. Nothing here ever prints the key itself.
 */
const INVISIBLE = /[\u0000-\u0020\u007f-\u00a0\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]+/g;

export function readKey(raw) {
  const text = String(raw ?? '').replace(/\u001b?\[20[01]~/g, '').replace(INVISIBLE, '').replace(/["'`‘’“”]/g, '');
  const whole = /AIza[0-9A-Za-z_-]{35}/.exec(text);
  if (whole) return whole[0];
  return text.replace(/^GOOGLE_TTS_API_KEY=/i, '').replace(/[,;]+$/, '');
}

/** What is visibly wrong with a key, in words Admin can act on. Empty when it looks right. */
export function keyProblem(key) {
  if (!key) return '';
  if (/^AIza[0-9A-Za-z_-]{35}$/.test(key)) return '';
  if (/^AIza/.test(key)) return `This key is ${key.length} characters long, but a Google API key has exactly 39. Part of it was not copied.`;
  if (/^AQ\./.test(key)) return 'This key starts with "AQ.". That kind is tied to a service account, and Google Text-to-Speech refuses it. You need a normal key that starts with "AIza".';
  if (/^GOCSPX-/.test(key)) return 'That is an OAuth client secret, not an API key. You need a key that starts with "AIza".';
  if (/apps\.googleusercontent\.com$/.test(key)) return 'That is an OAuth client ID, not an API key. You need a key that starts with "AIza".';
  if (/^\{|private_key|gserviceaccount/.test(key)) return 'That is a service account file, not an API key. You need a key that starts with "AIza".';
  if (/^ya29\./.test(key)) return 'That is a login token that stops working after an hour, not an API key. You need a key that starts with "AIza".';
  if (/^sk-/.test(key)) return 'That is an OpenAI key, not a Google one. You need a key that starts with "AIza".';
  if (/paste|your|replace|change|example|placeholder|dummy|api_?key|x{4,}/i.test(key)) return 'This is still the example text, not a real key. You need the key itself, which starts with "AIza".';
  if (/[^\u0021-\u007e]|\*{3,}|\.{3,}/.test(key)) return 'This key is hidden behind dots or stars. In Google Cloud press "Show key" first, then copy it.';
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key)) return 'That is the ID of a key, not the key itself. In Google Cloud press "Show key" and copy the text that starts with "AIza".';
  // Three letters and the length are enough to recognise what was pasted, and give nothing away.
  return `This is not a Google API key. It starts with "${key.slice(0, 3)}" and has ${key.length} characters. A real one starts with "AIza" and has 39.`;
}

/** The value of one setting in a .env file. The last line wins, as it does for the server itself. */
export function envValue(text, name) {
  const lines = String(text ?? '').split(/\r?\n/).map((line) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=(.*)$`).exec(line)?.[1]).filter((value) => value !== undefined);
  return lines.at(-1)?.trim() ?? '';
}

/** The first text that really looks like a key, else the first text there is, so its problem can be named. */
export function bestKey(raws) {
  const keys = raws.map(readKey).filter(Boolean);
  return keys.find((key) => !keyProblem(key)) ?? keys[0] ?? '';
}

const REASONS = {
  API_KEY_INVALID: 'Google does not know this key. It was deleted, or it was not copied exactly. Copy it again from Google Cloud.',
  SERVICE_DISABLED: 'The Cloud Text-to-Speech API is not switched on in the project this key belongs to. If you have just switched it on, wait 5 minutes and try again.',
  API_KEY_SERVICE_BLOCKED: 'The key is limited to other Google services. Edit it in Google Cloud and allow "Cloud Text-to-Speech API".',
  API_KEY_HTTP_REFERRER_BLOCKED: 'The key is limited to websites, but the voice is made on the server. Set "Application restrictions" to None.',
  API_KEY_IP_ADDRESS_BLOCKED: 'The key is limited to other IP addresses. Add this server’s address, or set "Application restrictions" to None.',
  API_KEY_ANDROID_APP_BLOCKED: 'The key is limited to Android apps. Set "Application restrictions" to None.',
  API_KEY_IOS_APP_BLOCKED: 'The key is limited to iPhone apps. Set "Application restrictions" to None.',
  BILLING_DISABLED: 'Billing is switched off for the project this key belongs to.',
  CONSUMER_SUSPENDED: 'Google has suspended the project this key belongs to. Open Google Cloud to see why.',
  CONSUMER_INVALID: 'The project this key belongs to no longer exists.',
  CREDENTIALS_MISSING: 'Google Text-to-Speech does not take this kind of key. You need a normal API key that starts with "AIza".',
};

/**
 * Why Google said no, in plain words.
 * @returns {{ note: string, stop: boolean }}
 */
export function googleRefusal(http, body, key = '') {
  let error = {};
  try { error = JSON.parse(body)?.error ?? {}; } catch { /* Not JSON: the status has to do. */ }
  const reason = (Array.isArray(error.details) ? error.details : []).map((item) => item?.reason).find(Boolean) ?? '';
  const said = String(error.message ?? '');
  if (http === 429) return { note: 'Google is busy. Too many lines at once.', stop: false };
  const shape = [400, 401, 403].includes(http) && (/^API_KEY_INVALID$|^CREDENTIALS_MISSING$|TOKEN/.test(reason) || http === 401) ? keyProblem(key) : '';
  if (shape) return { note: shape, stop: true };
  if (REASONS[reason]) return { note: REASONS[reason], stop: true };
  if (/billing/i.test(said)) return { note: REASONS.BILLING_DISABLED, stop: true };
  if (/has not been used|is disabled/i.test(said)) return { note: REASONS.SERVICE_DISABLED, stop: true };
  if (/api key not valid|api key expired/i.test(said)) return { note: REASONS.API_KEY_INVALID, stop: true };
  if (http === 401) return { note: REASONS.CREDENTIALS_MISSING, stop: true };
  // Google's own words, without anything that could be a key.
  const words = said.replace(/AIza[\w-]*|AQ\.[\w.-]*|https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return { note: `Google answered with error ${http}${words ? `: ${words}` : ''}`, stop: http === 403 };
}
