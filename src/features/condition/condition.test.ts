import { beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_CONDITION, conditionFromRow, conditionParts, conditionSummary, conditionToColumns, isConditionEmpty, loadLastGear, saveLastGear } from './condition'

describe('conditionFromRow', () => {
  it('treats missing columns as not entered', () => {
    expect(conditionFromRow({})).toEqual(EMPTY_CONDITION)
    expect(isConditionEmpty(conditionFromRow({ note: null }))).toBe(true)
  })
  it('ignores out-of-range scores and unknown gear, and drops gear items unless gear is on', () => {
    expect(conditionFromRow({ condition: 9 }).condition).toBeNull()
    expect(conditionFromRow({ gear: true, gear_items: ['belt', 'chalk'] }).gearItems).toEqual(['belt'])
    expect(conditionFromRow({ gear: false, gear_items: ['belt'] }).gearItems).toEqual([])
  })
})

describe('conditionToColumns', () => {
  it('keeps gear items only for gear "on" and turns a blank memo into null', () => {
    expect(conditionToColumns({ condition: 4, gear: false, gearItems: ['belt'], preworkout: true, note: '  ' })).toEqual({
      condition: 4, gear: false, gear_items: null, preworkout: true, note: null,
    })
    expect(conditionToColumns({ ...EMPTY_CONDITION, gear: true, gearItems: ['belt', 'suit'] }).gear_items).toEqual(['belt', 'suit'])
  })
  it('limits the memo to 500 characters', () => {
    expect(conditionToColumns({ ...EMPTY_CONDITION, note: 'あ'.repeat(600) }).note).toHaveLength(500)
  })
})

describe('summary', () => {
  it('reads the same everywhere and says 未入力 when nothing is set', () => {
    expect(conditionSummary(EMPTY_CONDITION)).toBe('未入力')
    const value = { condition: 4, gear: false, gearItems: [], preworkout: true, note: '肩' }
    expect(conditionParts(value)).toEqual(['コンディション 4', 'ギアなし', 'プレワークあり'])
    expect(conditionSummary(value)).toBe('コンディション 4 ・ギアなし ・プレワークあり ・メモあり')
    expect(conditionParts({ ...EMPTY_CONDITION, gear: true, gearItems: ['belt', 'wrist_wraps'] })).toEqual(['ギア ベルト・リストラップ'])
    expect(conditionParts({ ...EMPTY_CONDITION, gear: true })).toEqual(['ギアあり'])
  })
})

describe('last gear', () => {
  beforeEach(() => localStorage.clear())
  it('remembers only the gear choice per user', () => {
    expect(loadLastGear('u1')).toBeNull()
    saveLastGear('u1', { gear: true, gearItems: ['belt'] })
    expect(loadLastGear('u1')).toEqual({ gear: true, gearItems: ['belt'] })
    expect(loadLastGear('u2')).toBeNull()
    saveLastGear('u1', { gear: null, gearItems: [] })
    expect(loadLastGear('u1')).toBeNull()
  })
})
