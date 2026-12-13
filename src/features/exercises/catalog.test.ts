import { describe, expect, it } from 'vitest'
import { normalizeExerciseName } from '../../lib/calc'
import { emptyWeightIsBodyweight } from './catalog'

const exercise = (name: string, is_preset: boolean, is_bodyweight = false) =>
  ({ name_normalized: normalizeExerciseName(name), is_preset, is_bodyweight })

describe('emptyWeightIsBodyweight', () => {
  it('counts an empty weight as bodyweight for bodyweight exercises and the preset ab roller', () => {
    expect(emptyWeightIsBodyweight(exercise('チンニング', true, true))).toBe(true)
    expect(emptyWeightIsBodyweight(exercise('マイ懸垂', false, true))).toBe(true)
    expect(emptyWeightIsBodyweight(exercise('アブローラー', true))).toBe(true)
  })

  it('keeps an empty weight unfinished for loaded exercises and a self-made ab roller', () => {
    expect(emptyWeightIsBodyweight(exercise('ベンチプレス', true))).toBe(false)
    expect(emptyWeightIsBodyweight(exercise('アブドミナル', true))).toBe(false)
    expect(emptyWeightIsBodyweight(exercise('アブローラー', false))).toBe(false)
  })
})
