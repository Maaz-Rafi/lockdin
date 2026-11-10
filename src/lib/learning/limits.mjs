// Server configuration can lower processing limits within the supported safety bounds.
export function documentLimits(env = process.env) {
  const bounded = (value, fallback, maximum) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= maximum ? number : fallback;
  };
  const maxUploadMb = bounded(env.LEARNING_MAX_UPLOAD_MB, 50, 50);
  return {
    maxUploadMb,
    maxUploadBytes: maxUploadMb * 1024 * 1024,
    maxPages: bounded(env.LEARNING_MAX_PAGES, 300, 300),
  };
}
