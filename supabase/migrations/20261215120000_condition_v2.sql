-- コンディションを10段階にし、プレワークアウトをスティム／ノンスティムに分け、トレーニング開始時刻を残す。
-- 既存のコンディション（1〜5）は2倍して10段階にそろえる（2026-12-15時点で本番は2件）。
-- preworkout はスティム・ノンスティムのどちらかがあれば true（以前の記録との互換のために残す）。
alter table public.workouts drop constraint workouts_condition_check;
update public.workouts set condition = condition * 2 where condition is not null;
alter table public.workouts
  add constraint workouts_condition_check check (condition between 1 and 10),
  add column preworkout_stim boolean,
  add column preworkout_nonstim boolean,
  add column started_at timestamptz;
