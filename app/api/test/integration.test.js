// Runs against a real Postgres when DATABASE_URL is set (CI starts one as a service container).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPool, queries } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const skip = !process.env.DATABASE_URL && 'DATABASE_URL not set';

test('migrations apply once and the seed is queryable', { skip }, async () => {
  const db = createPool();
  try {
    await migrate(db);
    assert.equal(await migrate(db), 0, 'a second run applies nothing');
    const courses = await queries.listCourses(db);
    assert.equal(courses.length, 4);
    const course = await queries.getCourse(db, 'gitops-with-argo-cd');
    assert.equal(course.lessons.length, 4);
    assert.equal(await queries.enroll(db, 'gitops-with-argo-cd', 'ci@example.com'), 1);
    assert.equal(await queries.enroll(db, 'gitops-with-argo-cd', 'ci@example.com'), 0);
  } finally { await db.end(); }
});
