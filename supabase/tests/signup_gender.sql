-- Synthetic fixtures only; the entire suite is rolled back.
begin;
insert into auth.users(id, email, raw_user_meta_data) values
 ('a9000000-0000-4000-8000-00000000000a', 'sg-a@example.com', '{"display_name":"男の人","dots_formula":"male"}'),
 ('a9000000-0000-4000-8000-00000000000b', 'sg-b@example.com', '{"display_name":"女の人","dots_formula":"female"}'),
 ('a9000000-0000-4000-8000-00000000000c', 'sg-c@example.com', '{"display_name":"未回答"}'),
 ('a9000000-0000-4000-8000-00000000000d', 'sg-d@example.com', '{"display_name":"変な値","dots_formula":"other"}');
do $$ begin
  if (select dots_formula from public.community_profiles where user_id = 'a9000000-0000-4000-8000-00000000000a') is distinct from 'male' then raise exception 'male not saved'; end if;
  if (select dots_formula from public.community_profiles where user_id = 'a9000000-0000-4000-8000-00000000000b') is distinct from 'female' then raise exception 'female not saved'; end if;
  if (select dots_formula from public.community_profiles where user_id = 'a9000000-0000-4000-8000-00000000000c') is not null then raise exception 'formula set without an answer'; end if;
  if (select dots_formula from public.community_profiles where user_id = 'a9000000-0000-4000-8000-00000000000d') is not null then raise exception 'unknown value accepted'; end if;
  if (select dots_opt_in from public.community_profiles where user_id = 'a9000000-0000-4000-8000-00000000000a') then raise exception 'opted in by signup'; end if;
end $$;
rollback;
