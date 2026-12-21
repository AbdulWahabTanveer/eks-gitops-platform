import { notFound } from 'next/navigation';
import { api } from '../../../lib/api';
import Enroll from './enroll';

export default async function Course({ params }) {
  const { slug } = await params;
  const course = await api(`/api/courses/${encodeURIComponent(slug)}`);
  if (!course) notFound();
  return (
    <article>
      <a href="/" className="back">← All courses</a>
      <span className={`level level-${course.level}`}>{course.level}</span>
      <h1>{course.title}</h1>
      <p className="lead">{course.summary}</p>
      <ol className="lessons">
        {course.lessons.map((l) => <li key={l.position}><span>{l.title}</span><small>{l.minutes} min</small></li>)}
      </ol>
      <Enroll slug={course.slug} />
    </article>
  );
}
