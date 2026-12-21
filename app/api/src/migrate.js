// Applies migrations/*.sql in order, once each, inside a transaction per file.
// Runs as a Helm pre-install/pre-upgrade hook Job, so a failed migration stops the release
// before any new pod starts. An advisory lock keeps two runs from racing.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPool } from './db.js';
import { log } from './log.js';

const dir = fileURLToPath(new URL('../migrations/', import.meta.url));
const LOCK = 727001;

export async function migrate(db) {
  const client = await db.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [LOCK]);
    await client.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    let applied = 0;
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(dir + file, 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
        applied++; log.info('migration applied', { file });
      } catch (err) {
        await client.query('rollback');
        throw new Error(`${file}: ${err.message}`);
      }
    }
    log.info('migrations complete', { applied, total: files.length });
    return applied;
  } finally {
    await client.query('select pg_advisory_unlock($1)', [LOCK]).catch(() => {});
    client.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = createPool();
  // The database may still be starting when the hook runs; retry for about a minute.
  for (let attempt = 1; ; attempt++) {
    try { await migrate(db); break; }
    catch (err) {
      if (attempt >= 12 || !/ECONNREFUSED|ENOTFOUND|timeout|starting up/i.test(err.message)) { log.error('migration failed', { err: err.message }); process.exit(1); }
      log.warn('database not ready, retrying', { attempt });
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  await db.end();
}
