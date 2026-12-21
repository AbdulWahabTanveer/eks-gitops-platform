import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { config } from './config.js';
import { createPool } from './db.js';
import { createApp } from './app.js';
import { log } from './log.js';

const db = createPool();
const state = { draining: false };
const server = http.createServer(createApp({ db, state }));
server.keepAliveTimeout = 65000; // longer than the load balancer's idle timeout, to avoid 502s on reused connections

server.listen(config.port, () => log.info('listening', { port: config.port, ...config.release }));

// Graceful shutdown: fail readiness, wait for endpoints to update, finish in-flight requests, close the pool.
async function shutdown(signal) {
  if (state.draining) return;
  state.draining = true;
  log.info('draining', { signal });
  await sleep(Math.min(5000, config.shutdownGraceMs / 2));
  server.close(async () => { await db.end().catch(() => {}); log.info('stopped'); process.exit(0); });
  setTimeout(() => { log.warn('forced exit after grace period'); process.exit(1); }, config.shutdownGraceMs).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
