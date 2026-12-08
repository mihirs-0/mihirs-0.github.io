import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const origin = 'https://map-admin.mihirss.com';
const bindings = {
  ADMIN_USERNAME: 'fixture-admin', ADMIN_PASSWORD: 'fixture-password-for-tests-only',
  SESSION_SECRET: 'fixture-signing-key-for-tests-only-123456789', GITHUB_TOKEN: 'site-token',
  NOTEBOOK_GITHUB_TOKEN: 'notebook-token', LEDGER_BRANCH: 'map-of-reality',
};
const REPO = '/repos/mihirs-0/research-notebook/';
// A 1x1 PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// In-memory private repository. Any call to the public site repository fails the test.
function fakeGitHub() {
  const commits = { c0: { files: { 'README.md': '# notebook' } } };
  const trees = {}, blobs = {};
  const state = { head: 'c0', n: 0, commits };
  state.files = () => commits[state.head].files;
  state.service = async request => {
    const url = new URL(request.url);
    assert.ok(url.pathname.startsWith(REPO), 'only the notebook repo: ' + url.pathname);
    assert.equal(request.headers.get('authorization'), 'Bearer notebook-token');
    const path = url.pathname.slice(REPO.length);
    const body = ['POST', 'PATCH'].includes(request.method) ? await request.json() : null;
    if (request.method === 'GET' && path === 'git/ref/heads/main') return Response.json({ object: { sha: state.head } });
    if (request.method === 'GET' && path.startsWith('contents/')) {
      const ref = url.searchParams.get('ref');
      const content = commits[ref === 'main' ? state.head : ref]?.files[path.slice(9)];
      if (content == null) return new Response('missing', { status: 404 });
      if (content.startsWith('blob:')) return new Response(Buffer.from(content.slice(5), 'base64'));
      return Response.json({ sha: 'blob', content: Buffer.from(content).toString('base64') });
    }
    if (request.method === 'GET' && path.startsWith('git/commits/')) return Response.json({ tree: { sha: 'tree-' + path.slice(12) } });
    if (request.method === 'POST' && path === 'git/blobs') { const id = 'b' + (++state.n); blobs[id] = body.content; return Response.json({ sha: id }); }
    if (request.method === 'POST' && path === 'git/trees') {
      const files = { ...commits[body.base_tree.slice(5)].files };
      for (const f of body.tree) {
        assert.ok(f.path === 'journal/index.json' || /^journal\/posts\/[a-z0-9-]+\.json$/.test(f.path)
          || /^journal\/images\/[a-z0-9-]+\/[a-f0-9]{16}\.(png|jpg|gif|webp)$/.test(f.path), 'unexpected path ' + f.path);
        if (f.sha === null) delete files[f.path];
        else if (f.sha) files[f.path] = 'blob:' + blobs[f.sha];
        else files[f.path] = f.content;
      }
      const id = 't' + (++state.n); trees[id] = files; return Response.json({ sha: id });
    }
    if (request.method === 'POST' && path === 'git/commits') {
      const id = 'c' + (++state.n); commits[id] = { files: trees[body.tree], parents: body.parents, message: body.message };
      return Response.json({ sha: id });
    }
    if (request.method === 'PATCH' && path === 'git/refs/heads/main') {
      assert.equal(body.force, false);
      if (commits[body.sha].parents[0] !== state.head) return new Response('not a fast forward', { status: 422 });
      state.head = body.sha; return Response.json({ object: { sha: body.sha } });
    }
    throw new Error('unexpected GitHub call ' + request.method + ' ' + path);
  };
  return state;
}

test('Cloudflare runtime: personal blog', async t => {
  const gh = fakeGitHub();
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: ['index.js', 'blog.js', 'notebook.js'].map(f => ({ type: 'ESModule', path: fileURLToPath(new URL('../src/' + f, import.meta.url)) })),
    modulesRoot: fileURLToPath(new URL('../', import.meta.url)),
    compatibilityDate: '2026-10-01', bindings,
    ratelimits: { LOGIN_LIMITER: { namespace_id: '1044266898', simple: { limit: 5, period: 60 } } },
    outboundService: gh.service,
  }));
  t.after(() => mf.dispose());
  let cookie = '';
  async function call(path, { method = 'POST', data = {}, headers = {}, auth = true } = {}) {
    return mf.dispatchFetch(origin + path, { method,
      headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.7', ...(auth ? { cookie } : {}), ...headers },
      ...(method === 'GET' ? {} : { body: JSON.stringify(data) }),
    });
  }

  await t.test('needs the session, and only the notebook origin may call', async () => {
    assert.equal((await call('/api/notebook/blog/posts', { method: 'GET', auth: false })).status, 401);
    const r = await call('/api/login', { auth: false, data: { username: bindings.ADMIN_USERNAME, password: bindings.ADMIN_PASSWORD } });
    cookie = r.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('/api/notebook/blog/posts', { method: 'GET', headers: { origin: 'https://mihirss.com' } })).status, 403);
  });

  let src;
  await t.test('posts and images go to the private repository only', async () => {
    const r = await call('/api/notebook/blog/posts', { data: { title: 'Quiet thoughts', html: '<p>hi</p><img src="upload:i1">', images: { i1: 'data:image/png;base64,' + PNG } } });
    assert.equal(r.status, 201);
    assert.equal((await r.json()).slug, 'quiet-thoughts');
    assert.equal(gh.commits[gh.head].message, 'Personal blog: publish quiet-thoughts');
    const post = JSON.parse(gh.files()['journal/posts/quiet-thoughts.json']);
    src = post.html.match(/src="([^"]+)"/)[1];
    assert.match(src, /^https:\/\/map-admin\.mihirss\.com\/api\/notebook\/blog\/images\/quiet-thoughts\/[a-f0-9]{16}\.png$/);
    assert.deepEqual(JSON.parse(gh.files()['journal/index.json']).posts.map(p => p.slug), ['quiet-thoughts']);
    const list = await (await call('/api/notebook/blog/posts', { method: 'GET' })).json();
    assert.equal(list.posts[0].title, 'Quiet thoughts');
  });

  await t.test('images are served only to a signed-in session', async () => {
    const path = new URL(src).pathname;
    assert.equal((await call(path, { method: 'GET', auth: false, headers: { origin: '' } })).status, 401);
    const r = await mf.dispatchFetch(origin + path, { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.match(r.headers.get('cache-control'), /^private/);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), Buffer.from(PNG, 'base64'));
    assert.equal((await mf.dispatchFetch(origin + '/api/notebook/blog/images/quiet-thoughts/..%2Findex.json', { headers: { cookie } })).status, 404);
  });

  await t.test('deleting removes the post and its images', async () => {
    assert.equal((await call('/api/notebook/blog/posts/quiet-thoughts/delete')).status, 200);
    assert.deepEqual(Object.keys(gh.files()).sort(), ['README.md', 'journal/index.json']);
  });
});
