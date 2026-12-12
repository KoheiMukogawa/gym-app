-- お気に入りの曲（設計 docs/superpowers/specs/2026-12-12-favorite-song-design.md）。
-- 曲はiTunes検索の結果から選ぶ。ランキングの行と内訳画面に出すため、community_profiles に4列足し、
-- ランキングの2つの関数が `song` を返す。曲名・アーティストには禁止語のチェックを掛けない
-- （カタログの正式な曲名に当たってしまうため。直接書かれた不適切な文字は、通報と管理者の初期化で対応する）。
begin;

alter table public.community_profiles
  add column song_id bigint,
  add column song_title text,
  add column song_artist text,
  add column song_artwork text;

-- 4列は「全部ある」か「全部ない」かのどちらか（checkは結果が null のとき通すので、null でないことも書く）。ジャケットはAppleの画像のホストだけ（利用者は表を直接更新できるため、表の側でも制限する）。
alter table public.community_profiles add constraint community_profiles_song_check check (
  (song_id is null and song_title is null and song_artist is null and song_artwork is null)
  or (song_id is not null and song_title is not null and song_artist is not null and song_artwork is not null
      and song_id > 0
      and char_length(trim(song_title)) between 1 and 100
      and char_length(trim(song_artist)) between 1 and 100
      and char_length(song_artwork) <= 300
      and song_artwork ~ '^https://is[0-9]+-ssl\.mzstatic\.com/[A-Za-z0-9._/~%+-]+$')
);

-- 曲の保存と外し（4つとも null で外す）。プロフィールがまだ無い人は保存できない。
create or replace function public.save_favorite_song(p_id bigint, p_title text, p_artist text, p_artwork text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
 if u is null then raise exception 'ログインが必要です'; end if;
 if p_id is null and p_title is null and p_artist is null and p_artwork is null then
   update public.community_profiles set song_id = null, song_title = null, song_artist = null, song_artwork = null where user_id = u;
   return;
 end if;
 if p_id is null or p_id <= 0 or char_length(trim(coalesce(p_title, ''))) not between 1 and 100
    or char_length(trim(coalesce(p_artist, ''))) not between 1 and 100
    or coalesce(p_artwork, '') !~ '^https://is[0-9]+-ssl\.mzstatic\.com/[A-Za-z0-9._/~%+-]+$' or char_length(p_artwork) > 300 then
   raise exception 'この曲は登録できません'; end if;
 update public.community_profiles set song_id = p_id, song_title = trim(p_title), song_artist = trim(p_artist), song_artwork = p_artwork
  where user_id = u;
 if not found then raise exception 'プロフィールを保存してから登録してください'; end if;
end $$;

-- ランキングに曲を足す（ブロックの除外は今のまま）。
create or replace function public.global_ranking() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'ログインが必要です'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',p.display_name,'icon',p.icon,'bio','',
   'lifts',x.lifts,'total',x.total,'growth',x.growth,'dots',x.dots,'dots_opt_in',x.dots_opt_in,'points','[]'::jsonb,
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
   'song',case when p.song_id is null then null else jsonb_build_object('id',p.song_id,'title',p.song_title,'artist',p.song_artist,'artwork',p.song_artwork) end)
   order by x.total desc nulls last,p.user_id),'[]'::jsonb)
 into result
 from public.big3_member_stats(array(select m.user_id from public.community_members m where m.community_id=p_id
   and not exists(select 1 from public.user_blocks b where b.blocker_id=(select auth.uid()) and b.blocked_id=m.user_id))) x
 join public.community_profiles p on p.user_id=x.user_id;
 return result;
end $$;

-- 通報した時点の曲も残す。
create or replace function public.report_user(p_target uuid, p_reason text, p_detail text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); snap jsonb;
begin
 if u is null then raise exception 'ログインが必要です'; end if;
 if p_target is null or p_target = u or not public.can_see_member(u, p_target) then raise exception 'この操作はできません'; end if;
 if p_reason is null or p_reason not in ('name', 'photo', 'bio', 'impersonation', 'other') then raise exception '理由を選んでください'; end if;
 if char_length(coalesce(p_detail, '')) > 500 then raise exception '詳細は500文字までです'; end if;
 if (select count(*) from public.user_reports r where r.reporter_id = u and r.created_at > now() - interval '24 hours') >= 20 then
   raise exception '通報の上限に達しました。時間をおいてお試しください'; end if;
 select jsonb_build_object('display_name', c.display_name, 'icon', c.icon, 'bio', c.bio,
   'song_title', c.song_title, 'song_artist', c.song_artist) into snap
   from public.community_profiles c where c.user_id = p_target;
 insert into public.user_reports(reporter_id, target_id, reason, detail, snapshot)
 values (u, p_target, p_reason, trim(coalesce(p_detail, '')), coalesce(snap, '{}'::jsonb))
 on conflict (reporter_id, target_id) where resolved_at is null
 do update set reason = excluded.reason, detail = excluded.detail, snapshot = excluded.snapshot, created_at = now();
end $$;

-- 「プロフィールを初期化」「ランキングから外す」で、曲も外す。
create or replace function public.admin_resolve_report(p_target uuid, p_action text) returns integer
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); n integer;
begin
 if u is null then raise exception 'ログインが必要です'; end if;
 if not exists (select 1 from public.admins a where a.user_id = u) then raise exception '権限がありません'; end if;
 if p_action is null or p_action not in ('dismiss', 'reset', 'remove') then raise exception '操作を選んでください'; end if;
 if not exists (select 1 from public.user_reports r where r.target_id = p_target and r.resolved_at is null) then
   raise exception '未対応の通報が見つかりません'; end if;
 if p_action in ('reset', 'remove') then
   update public.community_profiles set display_name = 'Glogユーザー', icon = 'muscle', bio = '',
     song_id = null, song_title = null, song_artist = null, song_artwork = null,
     global_ranking = case when p_action = 'remove' then false else global_ranking end
   where user_id = p_target;
   update public.profiles set display_name = 'Glogユーザー', icon = 'muscle' where id = p_target;
 end if;
 update public.user_reports set resolved_at = now(),
   resolution = case p_action when 'dismiss' then 'dismissed' when 'reset' then 'reset' else 'removed' end
 where target_id = p_target and resolved_at is null;
 get diagnostics n = row_count;
 return n;
end $$;

revoke all on function public.save_favorite_song(bigint, text, text, text) from public, anon;
grant execute on function public.save_favorite_song(bigint, text, text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
