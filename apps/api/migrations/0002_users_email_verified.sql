alter table users
add column if not exists email_verified boolean not null default false;
