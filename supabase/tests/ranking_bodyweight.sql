-- Synthetic fixtures only; the entire suite is rolled back.
-- a: DOTS参加（体重あり）、b: DOTS不参加（体重あり）、c: 見る人（DOTS参加・体重なし）
begin;
insert into auth.users(id, email, raw_user_meta_data) values
 ('b8000000-0000-4000-8000-00000000000a', 'bw-a@example.com', '{"display_name":"参加","global_ranking":"true"}'),
 ('b8000000-0000-4000-8000-00000000000b', 'bw-b@example.com', '{"display_name":"不参加","global_ranking":"true"}'),
 ('b8000000-0000-4000-8000-00000000000c', 'bw-c@example.com', '{"display_name":"見る人","global_ranking":"true"}');
update public.community_profiles set dots_opt_in = true, dots_formula = 'male' where user_id in ('b8000000-0000-4000-8000-00000000000a', 'b8000000-0000-4000-8000-00000000000c');
insert into public.bodyweight_logs(user_id, recorded_on, bodyweight_kg) values
 ('b8000000-0000-4000-8000-00000000000a', '2026-11-01', 80.0),
 ('b8000000-0000-4000-8000-00000000000a', '2026-12-01', 78.5),
 ('b8000000-0000-4000-8000-00000000000b', '2026-12-01', 70.0);
insert into public.communities(id, owner_id, name) values ('b8000000-0000-4000-8000-0000000000c1', 'b8000000-0000-4000-8000-00000000000a', '体重の仲間');
insert into public.community_members(community_id, user_id) values
 ('b8000000-0000-4000-8000-0000000000c1', 'b8000000-0000-4000-8000-00000000000a'),
 ('b8000000-0000-4000-8000-0000000000c1', 'b8000000-0000-4000-8000-00000000000b'),
 ('b8000000-0000-4000-8000-0000000000c1', 'b8000000-0000-4000-8000-00000000000c');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-00000000000c', true);
do $$ declare a jsonb; b jsonb; c jsonb; begin
  -- 全体ランキング: 参加している人は一番新しい体重、していない人は体重の記録があっても null、記録のない人も null
  select e into a from jsonb_array_elements(public.global_ranking()) e where e->>'user_id' = 'b8000000-0000-4000-8000-00000000000a';
  select e into b from jsonb_array_elements(public.global_ranking()) e where e->>'user_id' = 'b8000000-0000-4000-8000-00000000000b';
  select e into c from jsonb_array_elements(public.global_ranking()) e where e->>'user_id' = 'b8000000-0000-4000-8000-00000000000c';
  if (a->>'bodyweight')::numeric <> 78.5 then raise exception 'global ranking lacks the latest bodyweight: %', a; end if;
  if b->'bodyweight' <> 'null'::jsonb then raise exception 'global ranking leaks a non-participant bodyweight: %', b; end if;
  if c->'bodyweight' <> 'null'::jsonb then raise exception 'no log should be null: %', c; end if;
  -- コミュニティのランキングも同じ
  select e into a from jsonb_array_elements(public.community_ranking('b8000000-0000-4000-8000-0000000000c1')) e where e->>'user_id' = 'b8000000-0000-4000-8000-00000000000a';
  select e into b from jsonb_array_elements(public.community_ranking('b8000000-0000-4000-8000-0000000000c1')) e where e->>'user_id' = 'b8000000-0000-4000-8000-00000000000b';
  if (a->>'bodyweight')::numeric <> 78.5 then raise exception 'community ranking lacks the latest bodyweight: %', a; end if;
  if b->'bodyweight' <> 'null'::jsonb then raise exception 'community ranking leaks a non-participant bodyweight: %', b; end if;
end $$;
rollback;
