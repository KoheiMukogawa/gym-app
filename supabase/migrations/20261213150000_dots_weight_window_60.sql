-- DOTSに使う体重を、記録日の前後14日以内から前後60日以内に広げる（一番近い日・同じ差なら前の日、は今のまま）。
-- 体重の記録が少ない人でも、DOTSが出やすくなる。体重は数週間ではDOTSの順位をほとんど動かさない。
-- 変えるのは big3_member_stats の体重を探す範囲だけ。kgのランキング・今月の伸び・推移は変わらない。
create or replace function public.big3_member_stats(p_user_ids uuid[])
returns table(user_id uuid, lifts jsonb, total numeric, growth numeric, dots numeric, dots_opt_in boolean, points jsonb)
language sql stable security definer set search_path = '' as $$
 with members as (
   select distinct u user_id from unnest(p_user_ids) u
 ), resolved as (
   select m.user_id,k.lift,coalesce(b.exercise_id,e.id) exercise_id from members m
   cross join (values ('squat','スクワット'),('bench','ベンチプレス'),('deadlift','デッドリフト')) k(lift,label)
   left join public.big3_exercise_mappings b on b.user_id=m.user_id and b.lift_type=k.lift
   left join public.exercises e on e.is_preset and e.name_normalized=k.label
 ), records as (
   select r.user_id,r.lift,(w.performed_at at time zone 'Asia/Tokyo')::date record_date,
     round(s.weight_kg*36/(37-s.reps),1) value
   from resolved r join public.workouts w on w.user_id=r.user_id
   join public.workout_sets s on s.workout_id=w.id and s.exercise_id=r.exercise_id
   where s.reps between 1 and 10 and s.weight_kg>0 and w.performed_at<=now()
 ), best as (
   select r.user_id,r.lift,max(d.value) value,
     max(d.value) filter(where d.record_date < date_trunc('month',now() at time zone 'Asia/Tokyo')::date) baseline
   from resolved r left join records d on d.user_id=r.user_id and d.lift=r.lift group by r.user_id,r.lift
 ), totals as (
   select b.user_id,jsonb_object_agg(b.lift,b.value) lifts,
     case when count(b.value)=3 then sum(b.value) end total,
     case when count(b.baseline)=3 then sum(b.value)-sum(b.baseline) end growth
   from best b group by b.user_id
 ), weighed as (
   -- Only opted-in members get a bodyweight lookup; nobody else's weight enters the result.
   select d.user_id,d.lift,max(public.dots_points(d.value,w.bodyweight_kg,p.dots_formula)) dots
   from records d
   join public.community_profiles p on p.user_id=d.user_id and p.dots_opt_in
   cross join lateral (
     select l.bodyweight_kg from public.bodyweight_logs l
     where l.user_id=d.user_id and l.recorded_on between d.record_date-60 and d.record_date+60
     order by abs(l.recorded_on-d.record_date),l.recorded_on limit 1
   ) w
   group by d.user_id,d.lift
 ), dots_totals as (
   select w.user_id,case when count(*)=3 then round(sum(w.dots),1) end dots from weighed w group by w.user_id
 ), daily as (
   select d.user_id,d.lift,d.record_date,max(d.value) value from records d group by d.user_id,d.lift,d.record_date
 ), series as (
   select d.user_id,jsonb_agg(jsonb_build_object('lift',d.lift,'date',d.record_date,'value',d.value) order by d.record_date,d.lift) points
   from daily d group by d.user_id
 )
 select t.user_id,t.lifts,t.total,t.growth,x.dots,coalesce(p.dots_opt_in,false),coalesce(s.points,'[]'::jsonb)
 from totals t
 left join dots_totals x on x.user_id=t.user_id
 left join public.community_profiles p on p.user_id=t.user_id
 left join series s on s.user_id=t.user_id
$$;
