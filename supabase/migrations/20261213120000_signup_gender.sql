-- 新規登録で聞いた性別（DOTSの係数）を、登録と同時にプロフィールへ入れる。
-- 画面は metadata の dots_formula（'male' / 'female'）を送る。ほかの値・無い場合は未設定のまま（あとで選べる）。
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path='' as $$
declare n text; i text; g boolean; f text;
begin
 n:=left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Glogユーザー'),30);
 if public.has_banned_word(n) then n:='Glogユーザー'; end if;
 i:=coalesce(new.raw_user_meta_data->>'profile_icon','muscle');
 if i not in ('muscle','initials','barbell') then i:='muscle'; end if;
 g:=coalesce(new.raw_user_meta_data->>'global_ranking','')='true';
 f:=new.raw_user_meta_data->>'dots_formula';
 if f is null or f not in ('male','female') then f:=null; end if;
 insert into public.profiles(id,display_name,icon) values(new.id,n,i);
 insert into public.community_profiles(user_id,display_name,icon,global_ranking,dots_formula) values(new.id,n,i,g,f);
 return new;
end $$;
