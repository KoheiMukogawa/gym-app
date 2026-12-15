export type MuscleGroup = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core'

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: '胸',
  back: '背中',
  legs: '脚',
  shoulders: '肩',
  arms: '腕',
  core: '腹筋',
}

export type Profile = {
  icon?: string
  id: string
  display_name: string
  created_at: string
}

export type Exercise = {
  id: string
  name: string
  name_normalized: string
  muscle_group: MuscleGroup
  is_preset: boolean
  /** チンニング・ディップスなど、体重＋加重（マイナスはアシスト）で負荷を数える種目 */
  is_bodyweight?: boolean
  created_by: string | null
  created_at: string
}

export type Workout = {
  id: string
  user_id: string
  performed_at: string
  note: string | null
  condition?: number | null
  gear?: boolean | null
  gear_items?: string[] | null
  preworkout?: boolean | null
  preworkout_stim?: boolean | null
  preworkout_nonstim?: boolean | null
  started_at?: string | null
  created_at: string
}

export type WorkoutSet = {
  id: string
  workout_id: string
  exercise_id: string
  set_index: number
  weight_kg: number
  reps: number
  /** セットごとのメモ（任意、200文字まで） */
  note?: string | null
  created_at: string
}

/** ワークアウトの実施日時を結合したセット。グラフ描画に使う。 */
export type SetWithDate = WorkoutSet & { performed_at: string }
