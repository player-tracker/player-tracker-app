// A drill's video is a link, never a file.
//
// The academy pays for no storage and no media server, so the app does not host video: a coach
// pastes a YouTube or Drive link and the plan opens it. This module is the one place that decides
// what a pasted link is, so the screen, the API's link check and the PDF all agree.
//
// parseVideoUrl never fetches anything: it reads the link and answers whether it is a link we can
// open, which provider it belongs to, and whether a machine can tell if it still works. A private
// Drive file cannot be checked from here, and this module says so instead of pretending.

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** Hosts a link check must never be pointed at: the API does the fetching. */
export function blockedHost(host) {
  const name = String(host || '').toLowerCase();
  if (!name || !name.includes('.')) return true;
  if (/(^|\.)(localhost|local|internal|lan|home)$/.test(name)) return true;
  if (/^(10|127)\./.test(name)) return true;
  if (/^192\.168\./.test(name)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(name)) return true;
  if (/^169\.254\./.test(name)) return true;
  if (/^0\./.test(name)) return true;
  return false;
}

function youtube(id) {
  if (!YOUTUBE_ID.test(String(id || ''))) return { ok: false, reason: 'shape' };
  return {
    ok: true,
    provider: 'youtube',
    id,
    openUrl: `https://www.youtube.com/watch?v=${id}`,
    checkable: true,
  };
}

/**
 * What a pasted link is.
 *   { ok: true, provider, id, openUrl, checkable }
 *   { ok: false, reason: 'empty' | 'scheme' | 'shape' | 'host' }
 */
export function parseVideoUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return { ok: false, reason: 'empty' };
  let parsed;
  try {
    parsed = new URL(text);
  } catch (err) {
    return { ok: false, reason: 'shape' };
  }
  if (parsed.protocol !== 'https:') return { ok: false, reason: 'scheme' };
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  if (host === 'youtu.be') return youtube(parsed.pathname.slice(1).split('/')[0]);

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const fromQuery = parsed.searchParams.get('v');
    if (fromQuery) return youtube(fromQuery);
    const fromPath = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (fromPath) return youtube(fromPath[1]);
    return { ok: false, reason: 'shape' };
  }

  if (host === 'drive.google.com') {
    const fromPath = parsed.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,})/);
    const id = fromPath ? fromPath[1] : parsed.searchParams.get('id');
    if (!id) return { ok: false, reason: 'shape' };
    return {
      ok: true,
      provider: 'drive',
      id,
      openUrl: `https://drive.google.com/file/d/${id}/view`,
      // a private file answers a signed-out fetch with a sign-in page, so no machine can promise
      // from outside that this link opens for the coach
      checkable: false,
    };
  }

  if (blockedHost(host)) return { ok: false, reason: 'host' };
  return { ok: true, provider: 'other', id: '', openUrl: parsed.toString(), checkable: true };
}

/** The provider's name in the reader's language. */
export function providerLabel(provider, locale) {
  const ar = locale !== 'en';
  if (provider === 'youtube') return ar ? 'يوتيوب' : 'YouTube';
  if (provider === 'drive') return ar ? 'درايف' : 'Drive';
  return ar ? 'لينك خارجي' : 'External link';
}
