create table if not exists login_failures (
  email text not null,
  at timestamptz not null
);

create index if not exists login_failures_email_at on login_failures (email, at);
