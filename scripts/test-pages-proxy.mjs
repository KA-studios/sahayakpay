import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../apps/mobile/public/_worker.js', import.meta.url), 'utf8');
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const env = { RENDER_API_URL: 'https://api.example.com', X_ORIGIN_VERIFY: 'test-secret' };
const request = (path = '/api/v1/auth/login') => new Request('https://app.example.com' + path, { method: 'POST', body: '{}', headers: { 'X-Origin-Verify': 'spoofed' } });
test('missing or invalid origin and missing secret fail closed', async () => {
  for (const config of [{}, {...env, RENDER_API_URL: 'https://api.example.com/api/v1'}, {...env, RENDER_API_URL: 'http://api.example.com'}, {...env, RENDER_API_URL: 'https://app.example.com'}, {...env, X_ORIGIN_VERIFY: ''}]) {
    const response = await worker.fetch(request(), config);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'PROXY_NOT_CONFIGURED');
  }
});
test('login and refresh preserve path, body, query, cookies and trusted secret', async (t) => {
  for (const path of ['/api/v1/auth/login', '/api/v1/auth/refresh']) {
    const mock = t.mock.method(globalThis, 'fetch', async (req) => {
      assert.equal(req.url, 'https://api.example.com' + path + '?a=1');
      assert.equal(req.headers.get('X-Origin-Verify'), 'test-secret');
      assert.equal(await req.text(), '{}');
      return new Response('{}', { headers: { 'Set-Cookie': 'session=test; HttpOnly; Secure' } });
    });
    const response = await worker.fetch(request(path + '?a=1'), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match(response.headers.get('Set-Cookie'), /HttpOnly/);
    assert.equal(mock.mock.callCount(), 1);
    mock.mock.restore();
  }
});
test('network failure returns sanitized 502', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('private details'); });
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /private details/);
});
test('health works without secret and static assets bypass proxy', async (t) => {
  t.mock.method(globalThis, 'fetch', async (req) => {
    assert.equal(req.url, 'https://api.example.com/healthz');
    assert.equal(req.headers.get('X-Origin-Verify'), null);
    return new Response('ok');
  });
  assert.equal((await worker.fetch(new Request('https://app.example.com/healthz'), { RENDER_API_URL: env.RENDER_API_URL })).status, 200);
  assert.equal(await (await worker.fetch(new Request('https://app.example.com/login'), { ASSETS: { fetch: () => new Response('asset') } })).text(), 'asset');
});
