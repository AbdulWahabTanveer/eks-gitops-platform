import { api } from '../lib/api';

export default async function Home() {
  const data = await api('/api/courses').catch(() => null);
  if (!data) return <p className="error">The API is not answering right now. Readiness probes keep this pod out of rotation until it does.</p>;
  return (
    <>
      <h1>Courses</h1>
      <ul className="grid">
        {data.courses.map((c) => (
          <li key={c.slug} className="card">
            <a href={`/courses/${c.slug}`}>
              <span className={`level level-${c.level}`}>{c.level}</span>
              <h2>{c.title}</h2>
              <p>{c.summary}</p>
              <small>{c.minutes} min · {c.enrolled} enrolled</small>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
