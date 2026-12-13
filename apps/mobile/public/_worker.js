const PROXY_PREFIXES = ['/api/', '/healthz', '/readyz'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const shouldProxy = PROXY_PREFIXES.some(
      (prefix) => url.pathname === prefix || url.pathname.startsWith(prefix)
    );

    if (!shouldProxy) {
      return env.ASSETS.fetch(request);
    }

    const upstreamBase = (env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (!upstreamBase) {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'PROXY_NOT_CONFIGURED',
            message: 'EXPO_PUBLIC_API_URL environment variable is not set on Cloudflare Pages',
          },
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const targetUrl = `${upstreamBase}${url.pathname}${url.search}`;
    const headers = new Headers(request.headers);
    headers.delete('host');
    if (env.X_ORIGIN_VERIFY) {
      headers.set('X-Origin-Verify', env.X_ORIGIN_VERIFY);
    }

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const upstreamReq = new Request(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });

    return fetch(upstreamReq);
  },
};
