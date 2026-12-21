import client from 'prom-client';
import { config } from './config.js';

export const registry = new client.Registry();
registry.setDefaultLabels({ app: 'course-api', env: config.release.environment });
client.collectDefaultMetrics({ register: registry });

// RED metrics: rate, errors and duration per route. The route label is the pattern,
// never the raw path, so a slug can't explode the series count.
export const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration by route, method and status',
  labelNames: ['route', 'method', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

export const enrollmentsTotal = new client.Counter({
  name: 'course_enrollments_total',
  help: 'Enrolments accepted',
  labelNames: ['course'],
  registers: [registry],
});

export const buildInfo = new client.Gauge({
  name: 'course_api_build_info',
  help: 'Always 1; labels carry the running version and commit',
  labelNames: ['version', 'commit'],
  registers: [registry],
});
buildInfo.set({ version: config.release.version, commit: config.release.commit }, 1);
