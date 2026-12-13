import { useCallback, useEffect, useRef, useState } from 'react'
import { AutoGrowTextarea } from '../../components/ui/AutoGrowTextarea'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import {
  EMPTY_CONDITION, GEAR_OPTIONS, NOTE_MAX, conditionSummary, isConditionEmpty, loadLastGear, saveLastGear,
  type GearItem, type WorkoutCondition,
} from './condition'
import { fetchWorkoutCondition, saveWorkoutCondition } from './queries'

/** 切れているときは暗く（なし）、入れると明るく（あり）。iPhoneの設定のスイッチと同じ形 */
function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
    className="flex h-11 w-14 shrink-0 items-center justify-end">
    {/* 丸は上下の真ん中に置き、左右の余白（2px）も上下と同じにする */}
    <span aria-hidden="true" className={`relative block h-7 w-12 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-bg ring-1 ring-inset ring-border'}`}>
      <span className={`absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full transition-all ${checked ? 'left-[1.375rem] bg-white' : 'left-0.5 bg-muted/60'}`} />
    </span>
  </button>
}

const row = 'flex min-h-12 items-center justify-between gap-3 py-2'
const rowLabel = 'text-base font-semibold'

function ConditionSheet({ initial, saving, error, onSave, onClose }: {
  initial: WorkoutCondition; saving: boolean; error: string | null
  onSave: (value: WorkoutCondition) => void; onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const set = (patch: Partial<WorkoutCondition>) => setValue((old) => ({ ...old, ...patch }))
  const toggleGear = (item: GearItem) => set({ gearItems: value.gearItems.includes(item) ? value.gearItems.filter((i) => i !== item) : [...value.gearItems, item] })
  return <BottomSheet title="今日のコンディション" closeLabel="閉じる" onDismiss={onClose} dismissible={!saving}>
    <form className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...value, gear: value.gear === true, preworkout: value.preworkout === true }) }}>
      <fieldset disabled={saving} className="min-w-0 divide-y divide-border">
        <div className="pb-3">
          <div role="group" aria-label="コンディション" className="flex rounded-lg bg-bg p-0.5">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={value.condition === n} onClick={() => set({ condition: value.condition === n ? null : n })}
              className={`min-h-9 flex-1 rounded-md text-base font-semibold tabular-nums ${value.condition === n ? 'bg-accent text-white' : 'text-muted'}`}>{n}</button>)}
          </div>
          {/* 向きは帯の両端の下に小さく置く（1の下に悪い、5の下に良い） */}
          <p className="mt-1 flex justify-between px-0.5 text-xs text-muted"><span>悪い</span><span>良い</span></p>
        </div>
        <div>
          <div className={row}>
            <span className={rowLabel}>ギア</span>
            <Switch label="ギア" checked={value.gear === true} onChange={(on) => set({ gear: on, gearItems: on ? value.gearItems : [] })} />
          </div>
          {/* iPhoneの設定アプリと同じく、種類は行に並べ、選んだ行にチェックマークを付ける */}
          {value.gear === true && <div role="group" aria-label="ギアの種類" className="mb-2 ml-4 divide-y divide-border border-t border-border">
            {GEAR_OPTIONS.map(([id, name]) => {
              const on = value.gearItems.includes(id)
              return <button key={id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleGear(id)}
                className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-base active:opacity-60">
                <span>{name}</span>
                <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 text-accent ${on ? '' : 'invisible'}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
              </button>
            })}
          </div>}
        </div>
        <div className={row}>
          <span className={rowLabel}>プレワークアウト</span>
          <Switch label="プレワークアウト" checked={value.preworkout === true} onChange={(on) => set({ preworkout: on })} />
        </div>
        <label className="block space-y-2 pt-3">
          <span className={`${rowLabel} block`}>メモ</span>
          <AutoGrowTextarea value={value.note} maxLength={NOTE_MAX} onChange={(e) => set({ note: e.target.value })} placeholder="例: 肩に違和感、朝食を抜いた"
            className="min-h-11 w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-fg" />
        </label>
      </fieldset>
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
      <Button type="submit" disabled={saving}>{saving ? '保存中…' : error ? 'もう一度保存' : '保存'}</Button>
    </form>
  </BottomSheet>
}

/**
 * 「今日のコンディション」の1行カード。押すと入力のシートが開く。
 * workoutId が無いときは、保存するときに ensureWorkout で今日のワークアウトを作る（記録画面）。
 * 履歴の編集では workoutId を渡す。
 */
export function ConditionCard({ userId, workoutId, ensureWorkout, initial = null, label = '今日のコンディション', onSaved }: {
  userId: string
  workoutId: string | null
  ensureWorkout?: () => Promise<string>
  /** すでに読み込んだ値（履歴の編集）。渡すと読み込まない */
  initial?: WorkoutCondition | null
  label?: string
  onSaved?: (value: WorkoutCondition) => void
}) {
  const [value, setValue] = useState<WorkoutCondition | null>(initial)
  const [loadFailed, setLoadFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savedHere = useRef(false)

  const load = useCallback(async (id: string) => {
    setLoadFailed(false)
    try {
      const loaded = await fetchWorkoutCondition(id)
      if (!savedHere.current) setValue(loaded ?? EMPTY_CONDITION)
    } catch { setLoadFailed(true) }
  }, [])
  useEffect(() => {
    if (initial !== null) { setValue(initial); return }
    if (workoutId) void load(workoutId)
    else if (!savedHere.current) setValue(null)
  }, [workoutId, initial, load])

  const current = value ?? EMPTY_CONDITION
  const openSheet = () => {
    setError(null)
    // まだ読めていないまま開いて保存すると、すでにある記録を空で上書きしてしまうので、読み直してから開く
    if (loadFailed && workoutId) { void load(workoutId).then(() => setOpen(true)); return }
    setOpen(true)
  }
  const formInitial = isConditionEmpty(current) && current.gear === null
    ? { ...current, ...(loadLastGear(userId) ?? {}) }
    : current

  async function save(next: WorkoutCondition) {
    setSaving(true)
    setError(null)
    try {
      const id = workoutId ?? (ensureWorkout ? await ensureWorkout() : null)
      if (!id) throw new Error('ワークアウトがありません')
      await saveWorkoutCondition(id, next)
      savedHere.current = true
      setValue(next)
      saveLastGear(userId, next)
      setOpen(false)
      onSaved?.(next)
    } catch {
      setError('保存できませんでした。電波のある所でもう一度お試しください。')
    } finally { setSaving(false) }
  }

  const filled = value !== null && !isConditionEmpty(value)
  return <>
    <button type="button" data-button-key="condition-card" onClick={openSheet}
      className="mx-4 mb-2 flex min-h-12 w-[calc(100%-2rem)] items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-2 text-left active:opacity-70">
      <span className={`block min-w-0 truncate text-sm ${filled ? 'font-semibold' : 'text-muted'}`}>{filled ? conditionSummary(value) : `${label}を入力`}</span>
      <span aria-hidden="true" className="text-lg text-muted">›</span>
    </button>
    {loadFailed && <p role="alert" className="mx-4 mb-2 text-xs text-accent">読み込めませんでした。押すと読み直します。</p>}
    {open && <ConditionSheet initial={formInitial} saving={saving} error={error} onSave={(v) => void save(v)} onClose={() => setOpen(false)} />}
  </>
}
