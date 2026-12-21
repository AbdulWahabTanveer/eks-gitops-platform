import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

// A fake database that answers the queries the handler makes.
const courses = [{ slug: 'kubernetes-foundations', title: 'Kubernetes Foundations', summary: 's', level: 'beginner', minutes: 95, enrolled: 0 }];
const fakeDb = (over = {}) => ({
  enrolled: new Set(),
  async query(sql, params = []) {
    if (over.fail) throw new Error('connection refused');
    if (sql === 'select 1') return { rows: [{}], rowCount: 1 };
    if (sql.includes('select 1 from courses')) return { rowCount: courses.some((c) => c.slug === params[0]) ? 1 : 0, rows: [] };
    if (sql.includes('insert into enrollments')) { const k = params.join('|'); const n = this.enrolled.has(k) ? 0 : 1; this.enrolled.add(k); return { rowCount: n, rows: [] }; }
    if (sql.includes('where c.slug = $1')) { const c = courses.find((x) => x.slug === params[0]); return { rows: c ? [{ ...c, lessons: [] }] : [] }; }
    return { rows: courses, rowCount: courses.length };
  },
});

async function call(app, method, path, body) {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  } finally { server.close(); }
}

test('liveness never touches the database', async () => {
  const r = await call(createApp({ db: fakeDb({ fail: true }) }), 'GET', '/healthz');
  assert.equal(r.status, 200);
});

test('readiness fails when the database is down, and while draining', async () => {
  assert.equal((await call(createApp({ db: fakeDb({ fail: true }) }), 'GET', '/readyz')).status, 500);
  assert.equal((await call(createApp({ db: fakeDb(), state: { draining: true } }), 'GET', '/readyz')).status, 503);
  assert.equal((await call(createApp({ db: fakeDb() }), 'GET', '/readyz')).status, 200);
});

test('lists and fetches courses', async () => {
  const app = createApp({ db: fakeDb() });
  assert.equal((await call(app, 'GET', '/api/courses')).body.courses.length, 1);
  assert.equal((await call(app, 'GET', '/api/courses/kubernetes-foundations')).body.title, 'Kubernetes Foundations');
  assert.equal((await call(app, 'GET', '/api/courses/nope')).status, 404);
  assert.equal((await call(app, 'GET', '/api/courses/..%2F..%2Fetc')).status, 404);
});

test('enrolment validates the email and is idempotent', async () => {
  const app = createApp({ db: fakeDb() });
  const path = '/api/courses/kubernetes-foundations/enrollments';
  assert.equal((await call(app, 'POST', path, { email: 'not-an-email' })).status, 422);
  assert.equal((await call(app, 'POST', path, { email: 'Ada@example.com' })).status, 201);
  assert.equal((await call(app, 'POST', path, { email: 'ada@example.com' })).status, 200, 'second enrolment is not a new row');
  assert.equal((await call(app, 'POST', '/api/courses/missing/enrollments', { email: 'a@b.co' })).status, 404);
});

test('errors never leak internals', async () => {
  const r = await call(createApp({ db: fakeDb({ fail: true }) }), 'GET', '/api/courses');
  assert.deepEqual(r.body, { error: 'Internal error' });
});

test('exposes Prometheus metrics and release info', async () => {
  const app = createApp({ db: fakeDb() });
  await call(app, 'GET', '/api/courses');
  const m = await call(app, 'GET', '/metrics');
  assert.match(m.body, /http_request_duration_seconds_bucket\{.*route="courses"/);
  assert.match(m.body, /course_api_build_info/);
  const info = await call(app, 'GET', '/api/info');
  assert.ok(info.body.version && info.body.environment && info.body.pod);
});
