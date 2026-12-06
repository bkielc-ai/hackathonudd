create schema if not exists community_match;
revoke all on schema community_match from public;

create table community_match.app_state (
  id integer primary key check (id = 1),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object')
);

alter table community_match.app_state enable row level security;
revoke all on table community_match.app_state from public;

insert into community_match.app_state (id) values (1);
