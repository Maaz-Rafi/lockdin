const YT_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;

/**
 * Extracts a canonical YouTube video ID from standard watch, youtu.be, shorts, or embed URLs.
 * Rejects non-YouTube URLs cleanly.
 * @param {string} rawUrl
 */
export function extractYouTubeVideoId(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(host)) {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  let candidate = '';
  if (host === 'youtu.be') {
    candidate = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
    candidate = parsed.pathname.split('/')[2] || '';
  } else {
    candidate = parsed.searchParams.get('v') || '';
  }
  return YT_ID_RE.test(candidate) ? candidate : null;
}

/**
 * Builds canonical watch & privacy-enhanced nocookie embed URLs.
 * @param {string} videoId
 */
export function buildSafeYouTubeLinks(videoId) {
  const clean = YT_ID_RE.test(String(videoId || '')) ? String(videoId) : '';
  if (!clean) return null;
  return {
    watchUrl: `https://www.youtube.com/watch?v=${clean}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${clean}`,
  };
}

/**
 * Server-side status check for optional YouTube Data API search key.
 */
export function getYouTubeApiStatus() {
  const key = process.env.YOUTUBE_DATA_API_KEY?.trim();
  return {
    configured: Boolean(key),
    message: key
      ? 'YouTube Data API search is active.'
      : 'YOUTUBE_DATA_API_KEY is optional and not set — add curated YouTube URLs directly anytime.',
  };
}
