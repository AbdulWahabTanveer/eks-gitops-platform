import pg from 'pg';
import { config } from './config.js';

export function createPool() {
  const pool = new pg.Pool(config.databaseUrl
    ? { connectionString: config.databaseUrl, max: 10 }
    : { ...config.db, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 3000 });
  // A dropped idle connection must not crash the process; the pool replaces it.
  pool.on('error', () => {});
  return pool;
}

export const queries = {
  listCourses: (db) => db.query(
    `select c.slug, c.title, c.summary, c.level, c.minutes,
            count(e.id)::int as enrolled
       from courses c left join enrollments e on e.course_id = c.id
      group by c.id order by c.id`).then((r) => r.rows),

  getCourse: (db, slug) => db.query(
    `select c.slug, c.title, c.summary, c.level, c.minutes,
            coalesce(json_agg(json_build_object('position', l.position, 'title', l.title, 'minutes', l.minutes)
                     order by l.position) filter (where l.id is not null), '[]') as lessons
       from courses c left join lessons l on l.course_id = c.id
      where c.slug = $1 group by c.id`, [slug]).then((r) => r.rows[0] || null),

  enroll: (db, slug, email) => db.query(
    `insert into enrollments (course_id, email)
     select id, $2 from courses where slug = $1
     on conflict (course_id, email) do nothing
     returning id`, [slug, email]).then((r) => r.rowCount),

  courseExists: (db, slug) => db.query('select 1 from courses where slug = $1', [slug]).then((r) => r.rowCount > 0),

  ping: (db) => db.query('select 1'),
};
