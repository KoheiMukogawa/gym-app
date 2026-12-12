-- 全体ランキングでも、ひとことを返す（これまでは空文字だった）。
-- 公開を選んだ人だけが対象なのは今のまま。ブロックの除外・曲も今のまま。
create or replace function public.global_ranking() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'ログインが必要です'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',p.display_name,'icon',p.icon,'bio',p.bio,
   'lifts',x.lifts,'total',x.total,'growth',x.growth,'dots',x.dots,'dots_opt_in',x.dots_opt_in,'points','[]'::jsonb,
   'song',case when p.song_id is null then null else jsonb_build_object('id',p.song_id,'title',p.song_title,'artist',p.song_artist,'artwork',p.song_artwork) end)
   order by x.total desc nulls last,p.user_id),'[]'::jsonb)
 into result
 from public.big3_member_stats(array(select c.user_id from public.community_profiles c where c.global_ranking
   and not exists(select 1 from public.user_blocks b where b.blocker_id=(select auth.uid()) and b.blocked_id=c.user_id))) x
 join public.community_profiles p on p.user_id=x.user_id;
 return result;
end $$;
