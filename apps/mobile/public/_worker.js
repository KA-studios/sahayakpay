const HEALTH_PATHS = new Set(['/healthz', '/readyz']);

function failure(status, code) {
  return Response.json({ success: false, error: {
    code, message: 'Service temporarily unavailable. Please try again later.',
  } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isHealth = HEALTH_PATHS.has(url.pathname);
    if (!isHealth && !url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    let upstream;
    try {
      upstream = new URL(env.RENDER_API_URL || '');
      if (upstream.protocol !== 'https:' || upstream.username || upstream.password ||
          upstream.pathname !== '/' || upstream.search || upstream.hash ||
          upstream.origin === url.origin) throw new Error('Invalid origin');
    } catch {
      return failure(503, 'PROXY_NOT_CONFIGURED');
    }
    if (!isHealth && !env.X_ORIGIN_VERIFY?.trim()) {
      return failure(503, 'PROXY_NOT_CONFIGURED');
    }

    // Assign pathname rather than resolving an untrusted relative URL.
    upstream.pathname = url.pathname;
    upstream.search = url.search;
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('X-Origin-Verify');
    if (!isHealth) headers.set('X-Origin-Verify', env.X_ORIGIN_VERIFY);
    try {
      const response = await fetch(new Request(upstream, {
        method: request.method,
        headers,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        duplex: 'half',
        redirect: 'manual',
      }));
      const result = new Response(response.body, response);
      result.headers.set('Cache-Control', 'no-store');
      return result;
    } catch {
      return failure(502, 'UPSTREAM_UNAVAILABLE');
    }
  },
};
