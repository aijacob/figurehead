import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHub, detectToken, parseRepoRef } from '../src/github.js';
import { RemoteRepo } from '../src/target/remote.js';
import { LocalRepo } from '../src/target/local.js';
import { audit } from '../src/audit.js';
import { defaultConfig } from '../src/config.js';
import path from 'node:path';
import { FIXTURES, readFixture } from './helpers.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });

test('parseRepoRef understands the common forms', () => {
  const want = { owner: 'aijacob', repo: 'unbot' };
  for (const s of ['aijacob/unbot', 'https://github.com/aijacob/unbot', 'https://github.com/aijacob/unbot.git', 'git@github.com:aijacob/unbot.git', 'git+https://github.com/aijacob/unbot.git', 'github:aijacob/unbot']) {
    assert.deepEqual(parseRepoRef(s), want, s);
  }
  assert.equal(parseRepoRef('not a repo'), null);
  assert.equal(parseRepoRef('https://gitlab.com/a/b'), null);
});

test('detectToken prefers GITHUB_TOKEN, then GH_TOKEN', () => {
  assert.deepEqual(detectToken({ env: { GITHUB_TOKEN: 'a', GH_TOKEN: 'b' }, useGh: false }), { token: 'a', source: 'GITHUB_TOKEN' });
  assert.deepEqual(detectToken({ env: { GH_TOKEN: 'b' }, useGh: false }), { token: 'b', source: 'GH_TOKEN' });
  assert.equal(detectToken({ env: {}, useGh: false }), null);
});

test('GitHub client: sends auth, waits out a short rate limit, then gives up on a long one', async () => {
  let n = 0;
  const seen = [];
  const fetch = async (url, init) => {
    seen.push(init.headers.authorization);
    n++;
    if (n === 1) return json({ message: 'rate limited' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000)) });
    return json({ ok: true }, 200, { 'x-ratelimit-remaining': '4999' });
  };
  const gh = new GitHub({ token: 't0k', fetch, maxWaitMs: 5000 });
  assert.deepEqual(await gh.get('/x'), { ok: true });
  assert.equal(n, 2);
  assert.deepEqual(seen, ['Bearer t0k', 'Bearer t0k']);
  assert.equal(gh.rate.remaining, 4999);

  const longWait = async () => json({ message: 'API rate limit exceeded' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) });
  const anon = new GitHub({ fetch: longWait, maxWaitMs: 1000 });
  await assert.rejects(anon.get('/x'), /rate limit reached.*Set GITHUB_TOKEN/);
});

test('GitHub client: 404 can be allowed, other errors carry the API message', async () => {
  const gh = new GitHub({ fetch: async () => json({ message: 'Not Found' }, 404) });
  assert.equal((await gh.request('GET', '/x', { allow404: true })).status, 404);
  await assert.rejects(gh.get('/x'), /Not Found/);
  await assert.rejects(new GitHub().graphql('{x}', {}), /needs a token/);
});

/** A fake GitHub API + raw host for one repo. */
function fakeGitHub(files) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.host === 'raw.githubusercontent.com') {
      const p = decodeURIComponent(u.pathname.split('/').slice(4).join('/'));
      return p in files ? new Response(files[p]) : new Response('404', { status: 404 });
    }
    if (u.pathname === '/repos/acme/goodtool') return json({ default_branch: 'main', description: 'Checks widgets.', homepage: '', topics: ['a'], has_issues: true, license: { spdx_id: 'MIT' }, html_url: 'https://github.com/acme/goodtool' });
    if (u.pathname === '/repos/acme/goodtool/git/trees/main') return json({ tree: Object.keys(files).map((p) => ({ path: p, type: 'blob' })), truncated: false });
    if (u.pathname === '/repos/acme/goodtool/releases') return json([{ tag_name: 'v1.2.0', body: 'Lots of good changes in this one.', draft: false, prerelease: false, published_at: '2026-11-01T00:00:00Z' }]);
    if (u.pathname === '/repos/acme/goodtool/compare/v1.2.0...main') return json({ ahead_by: 2, base_commit: { commit: { committer: { date: '2026-11-01T00:00:00Z' } } }, commits: [{ commit: { committer: { date: '2026-11-03T00:00:00Z' } } }] });
    if (u.pathname === '/repos/acme/goodtool/actions/runs') return json({ workflow_runs: [{ event: 'push', conclusion: 'success', name: 'CI', html_url: 'https://x' }] });
    if (u.host === 'github.com' && u.pathname === '/acme/goodtool') return new Response('<meta property="og:image" content="https://opengraph.githubassets.com/1/acme/goodtool">');
    if (u.host === 'github.com' && u.pathname.startsWith('/marketplace/actions/')) return new Response('nope', { status: 404 });
    return new Response('ok');
  };
  return { fetch, calls };
}

test('RemoteRepo: reads the tree and files, and GitHub-side rules run', async () => {
  const files = readFixture('good');
  const { fetch, calls } = fakeGitHub(files);
  const repo = new RemoteRepo({ owner: 'acme', repo: 'goodtool' }, { mode: 'remote', label: 'acme/goodtool', fetch, github: new GitHub({ fetch }), checkLinks: false });
  await repo.load();
  assert.ok(repo.hasFile('README.md'));
  assert.match(await repo.read('README.md'), /# goodtool/);
  const r = await audit(repo, defaultConfig());
  const status = (id) => r.rules.find((x) => x.id === id).status;
  assert.equal(status('metadata/description'), 'pass');
  assert.equal(status('metadata/homepage'), 'fail');
  assert.equal(status('metadata/topics'), 'fail');
  assert.equal(status('metadata/social-preview'), 'fail', 'default og:image counts as no custom preview');
  assert.equal(status('releases/fresh'), 'pass');
  assert.equal(status('ci/last-run'), 'pass');
  assert.equal(status('package/tarball'), 'skip', 'npm pack is local only');
  assert.ok(calls.every((u) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com|github\.com)\//.test(u)), 'only GitHub hosts');
});

test('LocalRepo: walks a non-git folder and reports offline reasons', async () => {
  const repo = new LocalRepo(path.join(FIXTURES, 'good'), { mode: 'local', label: 'good', offline: true });
  await repo.load();
  assert.ok(repo.hasFile('.github/workflows/ci.yml'));
  assert.ok(repo.hasFile('skills/goodtool/SKILL.md'));
  assert.equal(await repo.meta(), null);
  assert.match(repo.why('meta'), /offline/);
});

test('Repo: a rejected token falls back to unauthenticated reads', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push(Boolean(init?.headers?.authorization));
    if (init?.headers?.authorization) return json({ message: 'Bad credentials' }, 401);
    return json({ default_branch: 'main', description: 'd', topics: [], has_issues: true, html_url: 'x' });
  };
  const logs = [];
  const gh = new GitHub({ token: 'stale', fetch, log: (m) => logs.push(m) });
  const repo = new LocalRepo(path.join(FIXTURES, 'good'), { mode: 'local', label: 'good', fetch, github: gh, slug: { owner: 'acme', repo: 'goodtool' } });
  await repo.load();
  const meta = await repo.meta();
  assert.equal(meta.description, 'd');
  assert.deepEqual(seen, [true, false]);
  assert.match(logs.join(' '), /rejected the token/);
});

test('Repo: an API failure becomes a "not checked" reason, not a crash', async () => {
  const fetch = async () => json({ message: 'Server Error' }, 500);
  const repo = new LocalRepo(path.join(FIXTURES, 'good'), { mode: 'local', label: 'good', fetch, github: new GitHub({ fetch }), slug: { owner: 'acme', repo: 'goodtool' } });
  await repo.load();
  const r = await audit(repo, { ...defaultConfig(), checkLinks: false });
  const lic = r.rules.find((x) => x.id === 'community/license');
  assert.equal(lic.status, 'pass', 'local license check still runs');
  const desc = r.rules.find((x) => x.id === 'metadata/description');
  assert.equal(desc.status, 'skip');
  assert.match(desc.reason, /Server Error/);
  assert.ok(!r.rules.some((x) => x.status === 'error'), JSON.stringify(r.rules.filter((x) => x.status === 'error')));
});
