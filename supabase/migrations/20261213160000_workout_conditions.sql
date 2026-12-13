-- トレーニング前のコンディション（コンディション1〜5・ギア・プレワークアウト）を、ワークアウトごとに任意で残す。
-- メモは既存の workouts.note を使う（本番で全件空であることを確認済み）。RLS は既存の本人用のまま。
alter table public.workouts
  add column condition smallint check (condition between 1 and 5),
  add column gear boolean,
  add column gear_items text[],
  add column preworkout boolean;

alter table public.workouts
  add constraint workouts_gear_items_check check (
    gear_items is null or (
      gear is true
      and cardinality(gear_items) <= 4
      and gear_items <@ array['belt', 'wrist_wraps', 'knee_sleeves', 'suit']::text[]
    )
  ),
  add constraint workouts_note_length check (note is null or char_length(note) <= 500);
