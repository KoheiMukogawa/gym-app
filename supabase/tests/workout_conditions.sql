-- Synthetic fixtures only; the entire suite is rolled back.
begin;
insert into auth.users(id, email, raw_user_meta_data) values
 ('d0000000-0000-4000-8000-00000000000a', 'cond-a@glog.test', '{"display_name":"A"}'),
 ('d0000000-0000-4000-8000-00000000000b', 'cond-b@glog.test', '{"display_name":"B"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-00000000000a', true);
insert into public.workouts(id, user_id, condition, gear, gear_items, preworkout, preworkout_stim, preworkout_nonstim, started_at, note)
 values ('d0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-00000000000a', 10, true, array['belt','suit'], true, true, false, '2026-12-15 18:30+09', '肩に違和感');
do $$ begin
  begin
    update public.workouts set condition = 11 where id = 'd0000000-0000-4000-8000-0000000000a1';
    raise exception 'condition 11 accepted';
  exception when check_violation then null; end;
  begin
    update public.workouts set condition = 0 where id = 'd0000000-0000-4000-8000-0000000000a1';
    raise exception 'condition 0 accepted';
  exception when check_violation then null; end;
  begin
    update public.workouts set gear_items = array['gloves'] where id = 'd0000000-0000-4000-8000-0000000000a1';
    raise exception 'unknown gear accepted';
  exception when check_violation then null; end;
  begin
    update public.workouts set gear = false where id = 'd0000000-0000-4000-8000-0000000000a1';
    raise exception 'gear items kept while gear is false';
  exception when check_violation then null; end;
  begin
    update public.workouts set note = repeat('あ', 501) where id = 'd0000000-0000-4000-8000-0000000000a1';
    raise exception 'long note accepted';
  exception when check_violation then null; end;
end $$;
update public.workouts set gear_items = array['belt','power_belt','wrist_wraps','elbow_sleeves','knee_sleeves','lifting_shoes','lifting_straps','chalk','suit']
 where id = 'd0000000-0000-4000-8000-0000000000a1';
update public.workouts set gear = false, gear_items = null, note = repeat('あ', 500) where id = 'd0000000-0000-4000-8000-0000000000a1';

-- Another user can neither read nor change them.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-00000000000b', true);
do $$ begin
  if exists (select 1 from public.workouts) then raise exception 'other user workout visible'; end if;
end $$;
update public.workouts set condition = 1 where id = 'd0000000-0000-4000-8000-0000000000a1';

reset role;
do $$ begin
  if (select condition from public.workouts where id = 'd0000000-0000-4000-8000-0000000000a1') <> 10 then
    raise exception 'other user changed the condition'; end if;
  if (select gear from public.workouts where id = 'd0000000-0000-4000-8000-0000000000a1') is not false then
    raise exception 'gear false not stored'; end if;
  if (select preworkout from public.workouts where id = 'd0000000-0000-4000-8000-0000000000a1') is not true then
    raise exception 'preworkout not stored'; end if;
  if (select preworkout_stim and not preworkout_nonstim from public.workouts where id = 'd0000000-0000-4000-8000-0000000000a1') is not true then
    raise exception 'preworkout types not stored'; end if;
  if (select started_at from public.workouts where id = 'd0000000-0000-4000-8000-0000000000a1') <> '2026-12-15 09:30+00' then
    raise exception 'started_at not stored'; end if;
end $$;
rollback;
