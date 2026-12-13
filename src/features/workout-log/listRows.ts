import { validateSet } from '../../lib/dates'
import { toMessage } from '../../lib/errors'
import type { LoggedSet } from './logReducer'
import { kgToUnitText, unitToKg, type WeightUnit } from './weightUnit'

/** 一覧入力の1行。打ちかけの値も残せるよう、重量と回数は文字列のまま持つ。重量はそのときの単位（kg／lbs）の値 */
export type ListRow = { id: string; weight: string; reps: string; note: string }

/** どの種目の行か。種目を変えたときに、前の種目の行を取り違えないため。 */
export type ListRows = { exerciseId: string; rows: ListRow[] }

export type ListSavePlan = {
  /** 保存が済んだあとの、この種目のセット（行の順） */
  sets: LoggedSet[]
  /** 追加・変更があったセット（upsert する） */
  upserts: LoggedSet[]
  /** 行が消えた保存済みのセット */
  deletes: string[]
  /** 重量か回数の片方だけが入った行 */
  incomplete: string[]
  /** 範囲外などで保存できない行と、その理由 */
  invalid: { id: string; message: string } | null
}

export function newRow(weight = '', reps = '', note = ''): ListRow {
  return { id: crypto.randomUUID(), weight, reps, note }
}

/** まだ記録の無い種目を開いたときに並べておく空の行の数 */
export const DEFAULT_ROW_COUNT = 3

/** 空の行を DEFAULT_ROW_COUNT 行まで足す（空の行は保存しないので、使わなかった行は残らない） */
export function withDefaultRows(rows: ListRow[] = []): ListRow[] {
  return [...rows, ...Array.from({ length: Math.max(0, DEFAULT_ROW_COUNT - rows.length) }, () => newRow())]
}

/** 重量か回数の片方だけが入った行（保存できないが、打った値は残したい行）。emptyIsBodyweight の種目は重さが空なら自重（0）なので、回数だけの行は打ち終えた行 */
export function isIncompleteRow(row: ListRow, emptyIsBodyweight = false): boolean {
  if (emptyIsBodyweight && row.weight.trim() === '') return false
  return (row.weight.trim() === '') !== (row.reps.trim() === '')
}

/** 自重種目（とアブローラー）の重さが空の行は自重（0）として扱う */
export function rowWeightText(row: ListRow, emptyIsBodyweight: boolean): string {
  return emptyIsBodyweight && row.weight.trim() === '' && row.reps.trim() !== '' ? '0' : row.weight
}

/**
 * この種目の保存済みのセットを行にする。まだ無ければ空の3行（DEFAULT_ROW_COUNT）から始める。
 * 初期値を入れておくと、種目を開いただけで行っていないセットが保存されてしまうため、空にする。
 * held は前に開いたとき打ちかけのまま閉じた行で、保存済みのセットと同じIDならその位置に、ほかは末尾に戻す。
 */
export function rowsFromSets(sets: LoggedSet[], exerciseId: string, unit: WeightUnit = 'kg', held: ListRow[] = []): ListRows {
  const own = sets.filter((s) => s.exercise_id === exerciseId).sort((a, b) => a.set_index - b.set_index)
  const heldById = new Map(held.map((r) => [r.id, r]))
  const rows: ListRow[] = own.map((s) => heldById.get(s.id) ?? { id: s.id, weight: kgToUnitText(s.weight_kg, unit), reps: String(s.reps), note: s.note ?? '' })
  rows.push(...held.filter((r) => !own.some((s) => s.id === r.id)))
  // 保存済みのセットが無ければ、打ちかけの行に空の行を足して3行にする
  return { exerciseId, rows: own.length ? rows : withDefaultRows(rows) }
}

/** 前回の記録をそのまま行にする（「前回の記録を写す」） */
export function rowsFromPrevious(sets: LoggedSet[], unit: WeightUnit = 'kg'): ListRow[] {
  return sets.map((s) => newRow(kgToUnitText(s.weight_kg, unit), String(s.reps), s.note ?? ''))
}

function parseNumber(text: string): number {
  // 端末によっては小数点がカンマになる
  return Number(text.trim().replace(',', '.').replace('−', '-'))
}

/**
 * 行と、DBに保存済みのセットを比べて、保存の内容を決める。
 * 両方とも空の行は保存しない。片方だけの行は incomplete に入れ、ほかの行は保存できるようにする。
 * emptyIsBodyweight の種目（自重種目とアブローラー）は重さが空なら自重（0）として保存する。
 */
export function planListSave(rows: ListRow[], saved: LoggedSet[], exerciseId: string, minWeight: number, unit: WeightUnit = 'kg', emptyIsBodyweight = false): ListSavePlan {
  const byId = new Map(saved.map((s) => [s.id, s]))
  const sets: LoggedSet[] = []
  const upserts: LoggedSet[] = []
  const incomplete: string[] = []
  const kept = new Set<string>()
  let invalid: ListSavePlan['invalid'] = null
  let index = 0
  for (const row of rows) {
    const old = byId.get(row.id)
    const weightText = rowWeightText(row, emptyIsBodyweight)
    const hasWeight = weightText.trim() !== ''
    const hasReps = row.reps.trim() !== ''
    if (!hasWeight && !hasReps) continue
    // 打ちかけ・範囲外の行は消したわけではないので、保存済みの値があれば消さずに残す
    const keepOld = () => {
      if (!old) return
      kept.add(old.id)
      sets.push(old)
    }
    if (!hasWeight || !hasReps) { incomplete.push(row.id); keepOld(); continue }
    // lbsで打たれた値は、kgに直してから範囲を確かめる
    const weight = unitToKg(parseNumber(weightText), unit)
    const reps = parseNumber(row.reps)
    try { validateSet(weight, reps, minWeight) }
    catch (e) { invalid ??= { id: row.id, message: toMessage(e) }; keepOld(); continue }
    index = Math.max(index, ...sets.map((s) => s.set_index)) + 1
    const note = row.note.trim() ? row.note.trim().slice(0, 200) : null
    const set: LoggedSet = { id: row.id, exercise_id: exerciseId, set_index: index, weight_kg: weight, reps, ...(note ? { note } : {}) }
    sets.push(set)
    kept.add(set.id)
    if (!old || old.weight_kg !== weight || old.reps !== reps || old.set_index !== index || (old.note ?? null) !== note) upserts.push(set)
  }
  const deletes = saved.filter((s) => !kept.has(s.id)).map((s) => s.id)
  return { sets, upserts, deletes, incomplete, invalid }
}
