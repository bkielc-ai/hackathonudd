create role community_match_django nologin noinherit nobypassrls;

grant usage on schema community_match to community_match_django;
grant select, update (data) on community_match.app_state to community_match_django;

create policy app_state_django_select on community_match.app_state
  for select to community_match_django using (id = 1);

create policy app_state_django_update on community_match.app_state
  for update to community_match_django using (id = 1) with check (id = 1);
