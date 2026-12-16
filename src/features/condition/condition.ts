/** トレーニング前のコンディション。すべて任意で、null は未入力。 */
export type GearItem = 'belt' | 'power_belt' | 'wrist_wraps' | 'elbow_sleeves' | 'knee_sleeves' | 'lifting_shoes' | 'lifting_straps' | 'chalk' | 'suit'

export type WorkoutCondition = {
  /** 1（悪い）〜10（良い） */
  condition: number | null
  gear: boolean | null
  /** gear が true のときだけ入る */
  gearItems: GearItem[]
  /** スティム・ノンスティムのどちらかがあれば true。種類の列ができる前（2026-12-15より前）の記録は true だけのことがある */
  preworkout: boolean | null
  preworkoutStim: boolean | null
  preworkoutNonStim: boolean | null
  /** トレーニング開始時刻（ISO）。記録画面でメモを書き始めた時刻が入る */
  startedAt: string | null
  note: string
}

export const CONDITION_MAX = 10

export const GEAR_OPTIONS: readonly (readonly [GearItem, string])[] = [
  ['belt', 'ベルト'],
  ['power_belt', 'パワーベルト'],
  ['wrist_wraps', 'リストラップ'],
  ['elbow_sleeves', 'エルボースリーブ'],
  ['knee_sleeves', 'ニースリーブ'],
  ['lifting_shoes', 'リフティングシューズ'],
  ['lifting_straps', 'リフティングストラップ'],
  ['chalk', 'チョーク'],
  ['suit', 'スーツ・シングレット'],
]

export const NOTE_MAX = 500

export const EMPTY_CONDITION: WorkoutCondition = {
  condition: null, gear: null, gearItems: [], preworkout: null, preworkoutStim: null, preworkoutNonStim: null, startedAt: null, note: '',
}

/** workouts の行から取り出す。列が無い・知らない値は未入力として扱う。 */
export type ConditionColumns = {
  condition?: number | null
  gear?: boolean | null
  gear_items?: string[] | null
  preworkout?: boolean | null
  preworkout_stim?: boolean | null
  preworkout_nonstim?: boolean | null
  started_at?: string | null
  note?: string | null
}

export function conditionFromRow(row: ConditionColumns): WorkoutCondition {
  const known = new Set<string>(GEAR_OPTIONS.map(([id]) => id))
  return {
    condition: typeof row.condition === 'number' && row.condition >= 1 && row.condition <= CONDITION_MAX ? row.condition : null,
    gear: typeof row.gear === 'boolean' ? row.gear : null,
    gearItems: row.gear === true ? ((row.gear_items ?? []).filter((id) => known.has(id)) as GearItem[]) : [],
    preworkout: typeof row.preworkout === 'boolean' ? row.preworkout : null,
    preworkoutStim: typeof row.preworkout_stim === 'boolean' ? row.preworkout_stim : null,
    preworkoutNonStim: typeof row.preworkout_nonstim === 'boolean' ? row.preworkout_nonstim : null,
    startedAt: row.started_at ?? null,
    note: row.note ?? '',
  }
}

/** DBに書く列。ギアが「あり」でないときは種類を残さない（DBのチェック制約と同じ）。 */
export function conditionToColumns(value: WorkoutCondition): Required<ConditionColumns> {
  const note = value.note.trim().slice(0, NOTE_MAX)
  return {
    condition: value.condition,
    gear: value.gear,
    gear_items: value.gear === true && value.gearItems.length > 0 ? value.gearItems : null,
    preworkout: value.preworkout,
    preworkout_stim: value.preworkoutStim,
    preworkout_nonstim: value.preworkoutNonStim,
    started_at: value.startedAt,
    note: note === '' ? null : note,
  }
}

export function isConditionEmpty(value: WorkoutCondition): boolean {
  return value.condition === null && value.gear === null && value.preworkout === null && value.startedAt === null && value.note.trim() === ''
}

/** 開始時刻の「18:42」（端末の時刻） */
export function startTimeLabel(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** プレワークアウトの言い方。種類がない以前の記録は「あり」 */
export function preworkoutLabel(value: WorkoutCondition): string | null {
  if (value.preworkout === null) return null
  const kinds = [value.preworkoutStim && 'スティム', value.preworkoutNonStim && 'ノンスティム'].filter(Boolean)
  if (kinds.length) return kinds.join('・')
  return value.preworkout ? 'あり' : 'なし'
}

/** 1行の要約。履歴・Markdownでも同じ並びと言い方にそろえる。メモは含めない。 */
export function conditionParts(value: WorkoutCondition): string[] {
  const parts: string[] = []
  if (value.condition !== null) parts.push(`コンディション ${value.condition}`)
  const start = startTimeLabel(value.startedAt)
  if (start) parts.push(`開始 ${start}`)
  if (value.gear === false) parts.push('ギアなし')
  if (value.gear === true) {
    const names = value.gearItems.map((id) => GEAR_OPTIONS.find(([key]) => key === id)?.[1]).filter(Boolean)
    parts.push(names.length ? `ギア ${names.join('・')}` : 'ギアあり')
  }
  const pre = preworkoutLabel(value)
  if (pre) parts.push(value.preworkout ? `プレワーク ${pre}` : 'プレワークなし')
  return parts
}

export function conditionSummary(value: WorkoutCondition): string {
  const parts = conditionParts(value)
  if (value.note.trim() !== '') parts.push('メモあり')
  return parts.length ? parts.join(' ・') : '未入力'
}

const gearKey = (userId: string) => `glog:condition-gear:${userId}`

/** 前回のギアの選択。次のワークアウトの初期値にする（コンディション・プレワーク・メモは引き継がない）。 */
export function loadLastGear(userId: string): Pick<WorkoutCondition, 'gear' | 'gearItems'> | null {
  try {
    const raw = localStorage.getItem(gearKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { gear?: unknown; items?: unknown }
    if (typeof parsed.gear !== 'boolean') return null
    return conditionFromRowGear(parsed.gear, Array.isArray(parsed.items) ? (parsed.items as string[]) : [])
  } catch { return null }
}

function conditionFromRowGear(gear: boolean, items: string[]): Pick<WorkoutCondition, 'gear' | 'gearItems'> {
  const { gear: g, gearItems } = conditionFromRow({ gear, gear_items: items })
  return { gear: g, gearItems }
}

export function saveLastGear(userId: string, value: Pick<WorkoutCondition, 'gear' | 'gearItems'>): void {
  try {
    if (value.gear === null) localStorage.removeItem(gearKey(userId))
    else localStorage.setItem(gearKey(userId), JSON.stringify({ gear: value.gear, items: value.gearItems }))
  } catch { /* 初期値の記憶だけなので、保存できなくても困らない */ }
}
