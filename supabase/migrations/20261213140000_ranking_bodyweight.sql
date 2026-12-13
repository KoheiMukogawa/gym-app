-- ランキングのメンバーの詳細に体重を出すため、全体・コミュニティのランキングが `bodyweight`（一番新しい体重、kg）を返す。
-- DOTSに参加している人（dots_opt_in）だけ。参加していない人は、体重の記録があっても null で、体重を読みにも行かない。
-- ブロックの除外・曲・ひとことは今のまま。
create or replace function public.global_ranking() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'ログインが必要です'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',p.display_name,'icon',p.icon,'bio',p.bio,
   'lifts',x.lifts,'total',x.total,'growth',x.growth,'dots',x.dots,'dots_opt_in',x.dots_opt_in,'points','[]'::jsonb,
   'bodyweight',case when p.dots_opt_in then (select l.bodyweight_kg from public.bodyweight_logs l where l.user_id=p.user_id order by l.recorded_on desc limit 1) end,
   'song',case when p.song_id is null then null else jsonb_build_object('id',p.song_id,'title',p.song_title,'artist',p.song_artist,'artwork',p.song_artwork) end)
   order by x.total desc nulls last,p.user_id),'[]'::jsonb)
 into result
 from public.big3_member_stats(array(select c.user_id from public.community_profiles c where c.global_ranking
   and not exists(select 1 from public.user_blocks b where b.blocker_id=(select auth.uid()) and b.blocked_id=c.user_id))) x
 join public.community_profiles p on p.user_id=x.user_id;
 return result;
end $$;

create or replace function public.community_ranking(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.community_members where community_id=p_id and user_id=auth.uid()) then
   raise exception 'コミュニティに参加していません'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',p.display_name,'icon',p.icon,'bio',p.bio,
   'lifts',x.lifts,'total',x.total,'growth',x.growth,'dots',x.dots,'dots_opt_in',x.dots_opt_in,'points',x.points,
   'bodyweight',case when p.dots_opt_in then (select l.bodyweight_kg from public.bodyweight_logs l where l.user_id=p.user_id order by l.recorded_on desc limit 1) end,
   'song',case when p.song_id is null then null else jsonb_build_object('id',p.song_id,'title',p.song_title,'artist',p.song_artist,'artwork',p.song_artwork) end)
   order by x.total desc nulls last,p.user_id),'[]'::jsonb)
 into result
 from public.big3_member_stats(array(select m.user_id from public.community_members m where m.community_id=p_id
   and not exists(select 1 from public.user_blocks b where b.blocker_id=(select auth.uid()) and b.blocked_id=m.user_id))) x
 join public.community_profiles p on p.user_id=x.user_id;
 return result;
end $$;
