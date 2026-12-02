/* Bayfront City static site worker: serves game files, lobby at /, friendly JSON for missing backend APIs. */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (/^\/(?:animals|village)(?:\/|$)/.test(url.pathname)) {
      return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/lobby/') || url.pathname.startsWith('/matches/') || url.pathname.startsWith('/me/') || url.pathname.startsWith('/session')) {
      return Response.json({ ok: false, message: '線上帳號伺服器尚未啟用，單機模式可直接遊玩（本機存檔正常）。' }, { status: 501 });
    }
    return env.ASSETS.fetch(request);
  }
};
