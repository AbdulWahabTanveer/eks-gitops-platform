create table courses (
  id serial primary key,
  slug text not null unique,
  title text not null,
  summary text not null,
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  minutes int not null check (minutes > 0)
);

create table lessons (
  id serial primary key,
  course_id int not null references courses(id) on delete cascade,
  position int not null,
  title text not null,
  minutes int not null,
  unique (course_id, position)
);

create table enrollments (
  id bigserial primary key,
  course_id int not null references courses(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  unique (course_id, email)
);

create index enrollments_course_idx on enrollments (course_id);
