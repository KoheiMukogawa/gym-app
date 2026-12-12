-- Synthetic fixtures only; the entire suite is rolled back.
-- a: has a favorite song (global ranking)、b: viewer / reporter (global ranking)、c: admin
begin;
insert into auth.users(id, email, raw_user_meta_data) values
 ('a8000000-0000-4000-8000-00000000000a', 'fs-a@example.com', '{"display_name":"曲を選ぶ人","global_ranking":"true"}'),
 ('a8000000-0000-4000-8000-00000000000b', 'fs-b@example.com', '{"display_name":"聴く人","global_ranking":"true"}'),
 ('a8000000-0000-4000-8000-00000000000c', 'fs-c@example.com', '{"display_name":"運営"}');
insert into public.admins(user_id) values ('a8000000-0000-4000-8000-00000000000c');

-- Privileges: anon runs nothing; signed-in people may call the save function.
do $$ begin
  if has_function_privilege('anon', 'public.save_favorite_song(bigint, text, text, text)', 'execute') then raise exception 'anon can save a song'; end if;
  if not has_function_privilege('authenticated', 'public.save_favorite_song(bigint, text, text, text)', 'execute') then raise exception 'authenticated cannot save a song'; end if;
end $$;

set local role authenticated;

-- Signed out: refused.
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform public.save_favorite_song(1, 'a', 'b', 'https://is1-ssl.mzstatic.com/a.jpg'); raise exception 'saved signed out';
  exception when raise_exception then if sqlerrm <> 'ログインが必要です' then raise; end if; end;
end $$;

-- Saving: only catalog-looking values.
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-00000000000a', true);
do $$ declare art text := 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/08/23/fc/cover.jpg/100x100bb.jpg'; begin
  begin perform public.save_favorite_song(1440857781, '曲', '歌手', 'https://example.com/a.jpg'); raise exception 'other host accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1440857781, '曲', '歌手', 'http://is1-ssl.mzstatic.com/a.jpg'); raise exception 'http accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1440857781, '曲', '歌手', 'https://is1-ssl.mzstatic.com.evil.test/a.jpg'); raise exception 'look-alike host accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1440857781, '曲', '歌手', 'https://is1-ssl.mzstatic.com/a.jpg?x=1'); raise exception 'query string accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(0, '曲', '歌手', art); raise exception 'id 0 accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1, '', '歌手', art); raise exception 'empty title accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1, repeat('あ', 101), '歌手', art); raise exception 'long title accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  begin perform public.save_favorite_song(1, '曲', null, art); raise exception 'half-filled accepted';
  exception when raise_exception then if sqlerrm <> 'この曲は登録できません' then raise; end if; end;
  perform public.save_favorite_song(1440857781, '  Lose Yourself ', 'エミネム', art);
end $$;
do $$ begin
  if (select song_title from public.community_profiles where user_id = 'a8000000-0000-4000-8000-00000000000a') <> 'Lose Yourself' then
    raise exception 'song not saved or not trimmed'; end if;
  -- The table itself refuses half-filled or foreign values written directly.
  begin update public.community_profiles set song_title = null where user_id = 'a8000000-0000-4000-8000-00000000000a'; raise exception 'direct half-filled accepted';
  exception when check_violation then null; end;
  begin update public.community_profiles set song_artwork = 'https://example.com/x.jpg' where user_id = 'a8000000-0000-4000-8000-00000000000a';
    raise exception 'direct foreign host accepted';
  exception when check_violation then null; end;
end $$;

-- Others can only change their own song: b's save does not touch a's.
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-00000000000b', true);
select public.save_favorite_song(2, 'Other', 'Someone', 'https://is2-ssl.mzstatic.com/image/b.jpg');
do $$ begin
  if (select song_id from public.community_profiles where user_id = 'a8000000-0000-4000-8000-00000000000a') <> 1440857781 then
    raise exception 'another person changed the song'; end if;
end $$;
select public.save_favorite_song(null, null, null, null);

-- The global ranking carries the song; people without one get null.
do $$ declare a jsonb; b jsonb; begin
  select e into a from jsonb_array_elements(public.global_ranking()) e where e->>'user_id' = 'a8000000-0000-4000-8000-00000000000a';
  select e into b from jsonb_array_elements(public.global_ranking()) e where e->>'user_id' = 'a8000000-0000-4000-8000-00000000000b';
  if a->'song'->>'title' <> 'Lose Yourself' or a->'song'->>'artist' <> 'エミネム' or (a->'song'->>'id')::bigint <> 1440857781
    or a->'song'->>'artwork' not like 'https://is1-ssl.mzstatic.com/%' then raise exception 'ranking lacks the song: %', a; end if;
  if b->'song' <> 'null'::jsonb then raise exception 'song is not null for someone without one: %', b; end if;
end $$;

-- The community ranking carries it too.
reset role;
insert into public.communities(id, owner_id, name) values ('a8000000-0000-4000-8000-0000000000c1', 'a8000000-0000-4000-8000-00000000000a', '曲の仲間');
insert into public.community_members(community_id, user_id) values
 ('a8000000-0000-4000-8000-0000000000c1', 'a8000000-0000-4000-8000-00000000000a'),
 ('a8000000-0000-4000-8000-0000000000c1', 'a8000000-0000-4000-8000-00000000000b');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-00000000000b', true);
do $$ declare a jsonb; begin
  select e into a from jsonb_array_elements(public.community_ranking('a8000000-0000-4000-8000-0000000000c1')) e where e->>'user_id' = 'a8000000-0000-4000-8000-00000000000a';
  if a->'song'->>'title' <> 'Lose Yourself' then raise exception 'community ranking lacks the song: %', a; end if;
end $$;

-- A report keeps the song at that moment; an admin reset clears it.
select public.report_user('a8000000-0000-4000-8000-00000000000a', 'other', '');
reset role;
do $$ begin
  if (select snapshot->>'song_title' from public.user_reports where target_id = 'a8000000-0000-4000-8000-00000000000a') <> 'Lose Yourself' then
    raise exception 'report snapshot lacks the song'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-00000000000c', true);
select public.admin_resolve_report('a8000000-0000-4000-8000-00000000000a', 'reset');
reset role;
do $$ begin
  if (select song_id from public.community_profiles where user_id = 'a8000000-0000-4000-8000-00000000000a') is not null
    or (select song_title from public.community_profiles where user_id = 'a8000000-0000-4000-8000-00000000000a') is not null then
    raise exception 'the reset kept the song'; end if;
  if (select snapshot->>'song_title' from public.user_reports where target_id = 'a8000000-0000-4000-8000-00000000000a') <> 'Lose Yourself' then
    raise exception 'the reset rewrote the snapshot'; end if;
end $$;
rollback;
