-- ギアの種類に パワーベルト・エルボースリーブ・リフティングシューズ・リフティングストラップ を足す。
alter table public.workouts drop constraint workouts_gear_items_check;
alter table public.workouts
  add constraint workouts_gear_items_check check (
    gear_items is null or (
      gear is true
      and cardinality(gear_items) <= 8
      and gear_items <@ array[
        'belt', 'power_belt', 'wrist_wraps', 'elbow_sleeves', 'knee_sleeves',
        'lifting_shoes', 'lifting_straps', 'suit'
      ]::text[]
    )
  );
