import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react'
import { AutoGrowTextarea } from '../../components/ui/AutoGrowTextarea'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import {
  CONDITION_MAX, EMPTY_CONDITION, GEAR_OPTIONS, NOTE_MAX, conditionSummary, startTimeLabel, isConditionEmpty, loadLastGear, saveLastGear,
  type GearItem, type WorkoutCondition,
} from './condition'
import { localDate } from '../../lib/dates'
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

const PREWORKOUT_OPTIONS: readonly (readonly ['stim' | 'non_stim', string])[] = [['stim', 'スティム'], ['non_stim', 'ノンスティム']]

/** iPhoneの設定アプリと同じく、種類は行に並べ、選んだ行にチェックマークを付ける */
function CheckList<T extends string>({ label, options, isOn, onToggle }: {
  label: string; options: readonly (readonly [T, string])[]; isOn: (id: T) => boolean; onToggle: (id: T) => void
}) {
  return <div role="group" aria-label={label} className="mb-2 ml-4 divide-y divide-border border-t border-border">
    {options.map(([id, name]) => {
      const on = isOn(id)
      return <button key={id} type="button" role="checkbox" aria-checked={on} onClick={() => onToggle(id)}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-base active:opacity-60">
        <span>{name}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 text-accent ${on ? '' : 'invisible'}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      </button>
    })}
  </div>
}

const row = 'flex min-h-12 items-center justify-between gap-3 py-2'
const rowLabel = 'text-base font-semibold'

/** "18:42" と日付（YYYY-MM-DD）から ISO を作る。日付は端末の時刻で読む */
function timeToIso(time: string, day: string): string | null {
  const date = new Date(`${day}T${time}`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * 入力欄に焦点が入ったら、キーボードで狭くなったシートの中を、指でスクロールしなくても欄が見える位置まで送る。
 * iOSはキーボードが出きるまで表示領域の大きさが何度か変わるので、そのたびと、少し後にも合わせ直す。
 */
function useRevealOnFocus(container: RefObject<HTMLElement | null>, target: RefObject<HTMLElement | null>) {
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])
  return useCallback(() => {
    cleanup.current?.()
    const viewport = window.visualViewport
    let frame = 0
    const reveal = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = target.current?.getBoundingClientRect()
        const scroller = container.current
        if (!box || !scroller) return
        const area = scroller.getBoundingClientRect()
        // 欄の下端を見せ、収まるなら見出しの「メモ」も見せる
        if (box.bottom > area.bottom - 8) scroller.scrollTop += box.bottom - area.bottom + 8
        const top = target.current!.getBoundingClientRect().top
        if (top < area.top + 4) scroller.scrollTop -= area.top + 4 - top
      })
    }
    const timers = [0, 120, 300, 600].map((ms) => window.setTimeout(reveal, ms))
    viewport?.addEventListener('resize', reveal)
    window.addEventListener('resize', reveal)
    cleanup.current = () => {
      cancelAnimationFrame(frame)
      timers.forEach((t) => window.clearTimeout(t))
      viewport?.removeEventListener('resize', reveal)
      window.removeEventListener('resize', reveal)
      cleanup.current = null
    }
  }, [container, target])
}

function ConditionSheet({ initial, saving, error, autoStart, day, onSave, onClose }: {
  initial: WorkoutCondition; saving: boolean; error: string | null
  /** メモを書き始めた時刻を、開始時刻として自動で入れる（記録画面） */
  autoStart: boolean
  /** ワークアウトの日（YYYY-MM-DD）。開始時刻を手で入れるときの日付 */
  day: string
  onSave: (value: WorkoutCondition) => void; onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const set = (patch: Partial<WorkoutCondition>) => setValue((old) => ({ ...old, ...patch }))
  const toggleGear = (item: GearItem) => set({ gearItems: value.gearItems.includes(item) ? value.gearItems.filter((i) => i !== item) : [...value.gearItems, item] })
  const scroller = useRef<HTMLFormElement>(null)
  const memo = useRef<HTMLDivElement>(null)
  const revealMemo = useRevealOnFocus(scroller, memo)
  const noteId = useId()
  const start = startTimeLabel(value.startedAt)
  const startDay = value.startedAt ? localDate(value.startedAt) : day
  const changeNote = (note: string) => set({
    note,
    ...(autoStart && value.startedAt === null && value.note.trim() === '' && note.trim() !== '' ? { startedAt: new Date().toISOString() } : {}),
  })
  // 切れているスイッチは「なし」で残す。種類を選ばない「あり」もよい（以前の種類のない記録と同じ）
  const save = () => {
    const preworkout = value.preworkout === true
    onSave({
      ...value, gear: value.gear === true, preworkout,
      preworkoutStim: preworkout && value.preworkoutStim === true, preworkoutNonStim: preworkout && value.preworkoutNonStim === true,
    })
  }
  return <BottomSheet title="今日のコンディション" closeLabel="閉じる" onDismiss={onClose} dismissible={!saving}>
    <form ref={scroller} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <fieldset disabled={saving} className="min-w-0 divide-y divide-border">
        <div className="pb-3">
          <div role="group" aria-label="コンディション" className="flex rounded-lg bg-bg p-0.5">
            {Array.from({ length: CONDITION_MAX }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={value.condition === n} onClick={() => set({ condition: value.condition === n ? null : n })}
              className={`min-h-11 min-w-0 flex-1 rounded-md text-base font-semibold tabular-nums ${value.condition === n ? 'bg-accent text-white' : 'text-muted'}`}>{n}</button>)}
          </div>
          {/* 向きは帯の両端の下に小さく置く（1の下に悪い、10の下に良い） */}
          <p className="mt-1 flex justify-between px-0.5 text-xs text-muted"><span>悪い</span><span>良い</span></p>
        </div>
        {/* コンディションの数字の中身をそのまま書けるよう、メモはすぐ下に置く */}
        <div ref={memo} className="space-y-2 py-3">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <label htmlFor={noteId} className={rowLabel}>メモ</label>
            {/* 開始時刻。押すと時刻を選べる（透明な時刻の入力を重ねる） */}
            <span className="relative flex min-h-8 items-center rounded-full bg-bg px-3 text-sm tabular-nums">
              <span aria-hidden="true" className={start ? 'text-fg' : 'text-muted'}>{start ? `開始 ${start}` : '開始時刻'}</span>
              <input type="time" aria-label="トレーニング開始時刻" value={start ? start.padStart(5, '0') : ''}
                onChange={(e) => set({ startedAt: e.target.value ? timeToIso(e.target.value, startDay) : null })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </span>
          </div>
          <AutoGrowTextarea id={noteId} value={value.note} maxLength={NOTE_MAX} onChange={(e) => changeNote(e.target.value)} onFocus={revealMemo}
            placeholder="例: 寝不足で6、肩に違和感"
            className="min-h-11 w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-fg" />
        </div>
        <div>
          <div className={row}>
            <span className={rowLabel}>ギア</span>
            <Switch label="ギア" checked={value.gear === true} onChange={(on) => set({ gear: on, gearItems: on ? value.gearItems : [] })} />
          </div>
          {value.gear === true && <CheckList label="ギアの種類" options={GEAR_OPTIONS} isOn={(id) => value.gearItems.includes(id)} onToggle={toggleGear} />}
        </div>
        {/* ギアと同じく、オンにしたら種類を選ぶ */}
        <div>
          <div className={row}>
            <span className={rowLabel}>プレワークアウト</span>
            <Switch label="プレワークアウト" checked={value.preworkout === true}
              onChange={(on) => set(on ? { preworkout: true } : { preworkout: false, preworkoutStim: false, preworkoutNonStim: false })} />
          </div>
          {value.preworkout === true && <CheckList label="プレワークアウトの種類" options={PREWORKOUT_OPTIONS}
            isOn={(id) => (id === 'stim' ? value.preworkoutStim : value.preworkoutNonStim) === true}
            onToggle={(id) => set(id === 'stim' ? { preworkoutStim: !value.preworkoutStim } : { preworkoutNonStim: !value.preworkoutNonStim })} />}
        </div>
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
export function ConditionCard({ userId, workoutId, ensureWorkout, initial = null, label = '今日のコンディション', autoStart = false, day, onSaved }: {
  userId: string
  workoutId: string | null
  ensureWorkout?: () => Promise<string>
  /** すでに読み込んだ値（履歴の編集）。渡すと読み込まない */
  initial?: WorkoutCondition | null
  label?: string
  /** メモを書き始めた時刻を開始時刻として入れる（記録画面だけ。履歴の編集では後から書くので入れない） */
  autoStart?: boolean
  /** ワークアウトの日（YYYY-MM-DD）。省略すると今日 */
  day?: string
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
    {open && <ConditionSheet initial={formInitial} autoStart={autoStart} day={day ?? localDate()} saving={saving} error={error} onSave={(v) => void save(v)} onClose={() => setOpen(false)} />}
  </>
}
