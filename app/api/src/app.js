// The HTTP handler, kept free of servers and sockets so it can be tested with a fake database.
import { config } from './config.js';
import { queries } from './db.js';
import { log } from './log.js';
import { registry, httpDuration, enrollmentsTotal } from './metrics.js';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const SLUG = /^[a-z0-9-]{1,64}$/;

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function readJson(req, limit = 4096) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('Body must be JSON'), { status: 400 }); }
}

export function createApp({ db, state = { draining: false } }) {
  const routes = [
    ['GET', /^\/healthz$/, 'healthz', () => [200, { status: 'ok' }]],
    ['GET', /^\/readyz$/, 'readyz', async () => {
      // Readiness fails while draining, so the Service stops sending traffic before the process exits.
      if (state.draining) return [503, { status: 'draining' }];
      await queries.ping(db);
      return [200, { status: 'ready' }];
    }],
    ['GET', /^\/api\/info$/, 'info', () => [200, { ...config.release, uptimeSeconds: Math.round(process.uptime()) }]],
    ['GET', /^\/api\/courses$/, 'courses', async () => [200, { courses: await queries.listCourses(db) }]],
    ['GET', /^\/api\/courses\/([^/]+)$/, 'course', async (_req, [slug]) => {
      if (!SLUG.test(slug)) return [404, { error: 'Course not found' }];
      const course = await queries.getCourse(db, slug);
      return course ? [200, course] : [404, { error: 'Course not found' }];
    }],
    ['POST', /^\/api\/courses\/([^/]+)\/enrollments$/, 'enroll', async (req, [slug]) => {
      if (!SLUG.test(slug) || !(await queries.courseExists(db, slug))) return [404, { error: 'Course not found' }];
      const { email } = await readJson(req);
      if (typeof email !== 'string' || !EMAIL.test(email)) return [422, { error: 'A valid email is required' }];
      const created = await queries.enroll(db, slug, email.toLowerCase());
      if (created) enrollmentsTotal.inc({ course: slug });
      return [created ? 201 : 200, { enrolled: true, course: slug }];
    }],
  ];

  return async function handle(req, res) {
    const started = process.hrtime.bigint();
    const url = new URL(req.url, 'http://local');
    let route = 'unmatched', status = 500;
    try {
      if (req.method === 'GET' && url.pathname === '/metrics') {
        route = 'metrics'; status = 200;
        res.writeHead(200, { 'content-type': registry.contentType });
        return res.end(await registry.metrics());
      }
      const hit = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
      if (!hit) { status = 404; return json(res, 404, { error: 'Not found' }); }
      const [, re, name, fn] = hit; route = name;
      const [code, body] = await fn(req, url.pathname.match(re).slice(1).map(decodeURIComponent));
      status = code; json(res, code, body);
    } catch (err) {
      status = err.status || 500;
      if (status >= 500) log.error('request failed', { route, err: err.message });
      json(res, status, { error: status >= 500 ? 'Internal error' : err.message });
    } finally {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      if (route !== 'metrics' && route !== 'healthz' && route !== 'readyz') httpDuration.observe({ route, method: req.method, status }, seconds);
    }
  };
}
