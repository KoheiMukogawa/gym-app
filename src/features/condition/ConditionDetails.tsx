import { CONDITION_MAX, conditionParts, type WorkoutCondition } from './condition'

/**
 * その日のコンディション（1〜10）・開始時刻・ギア・プレワークアウト・メモ。
 * 種目のグラフで選んだ日の記録の上に出す。未入力の項目は出さない。
 */
export function ConditionDetails({ value }: { value: WorkoutCondition }) {
  const rest = conditionParts({ ...value, condition: null })
  const note = value.note.trim()
  return <div aria-label="その日のコンディション" className="space-y-1.5 rounded-xl border border-border bg-surface px-4 py-3">
    {value.condition !== null && <div className="flex items-center gap-3">
      <span className="text-sm text-muted">コンディション</span>
      <span className="text-lg font-bold tabular-nums">{value.condition}<span className="text-xs font-normal text-muted"> / {CONDITION_MAX}</span></span>
      <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-border">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${(value.condition / CONDITION_MAX) * 100}%` }} />
      </span>
    </div>}
    {rest.length > 0 && <p className="text-xs text-muted">{rest.join(' ・')}</p>}
    {note && <p className="whitespace-pre-wrap break-words text-sm">{note}</p>}
  </div>
}
