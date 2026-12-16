import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ConditionCard } from './ConditionCard'
import { EMPTY_CONDITION } from './condition'

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

const { fetchWorkoutCondition, saveWorkoutCondition } = vi.hoisted(() => ({ fetchWorkoutCondition: vi.fn(), saveWorkoutCondition: vi.fn() }))
vi.mock('./queries', () => ({ fetchWorkoutCondition, saveWorkoutCondition }))

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); fetchWorkoutCondition.mockResolvedValue(null); saveWorkoutCondition.mockResolvedValue(undefined) })

it('creates today\'s workout on save and shows a one-line summary', async () => {
  const ensureWorkout = vi.fn().mockResolvedValue('w1')
  render(<ConditionCard userId="u1" workoutId={null} ensureWorkout={ensureWorkout} />)
  expect(screen.getByText('今日のコンディションを入力')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.click(screen.getByRole('button', { name: '4' }))
  await userEvent.click(screen.getByRole('switch', { name: 'ギア' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'ベルト' }))
  await userEvent.click(screen.getByRole('switch', { name: 'プレワークアウト' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'スティム' }))
  await userEvent.type(screen.getByLabelText('メモ'), '肩に違和感')
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(ensureWorkout).toHaveBeenCalled()
  expect(saveWorkoutCondition).toHaveBeenCalledWith('w1', { ...EMPTY_CONDITION, condition: 4, gear: true, gearItems: ['belt'], preworkout: true, preworkoutStim: true, preworkoutNonStim: false, note: '肩に違和感' })
  expect(await screen.findByText('コンディション 4 ・ギア ベルト ・プレワーク スティム ・メモあり')).toBeInTheDocument()
})

it('keeps the input and offers a retry when saving fails', async () => {
  saveWorkoutCondition.mockRejectedValueOnce(new Error('Failed to fetch'))
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.click(screen.getByRole('button', { name: '2' }))
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('保存できませんでした')
  expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'もう一度保存' }))
  expect(saveWorkoutCondition).toHaveBeenCalledTimes(2)
})

it('starts the gear choice from last time but not the score', async () => {
  localStorage.setItem('glog:condition-gear:u1', JSON.stringify({ gear: true, items: ['suit'] }))
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  expect(screen.getByRole('checkbox', { name: 'スーツ・シングレット' })).toBeChecked()
  expect(screen.getByRole('switch', { name: 'ギア' })).toBeChecked()
  expect(screen.getByRole('switch', { name: 'プレワークアウト' })).not.toBeChecked()
  expect(screen.queryByRole('checkbox', { name: 'スティム' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'false')
})

it('saves a switch that was left off as なし', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.click(screen.getByRole('button', { name: '3' }))
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(saveWorkoutCondition).toHaveBeenCalledWith('w1', { ...EMPTY_CONDITION, condition: 3, gear: false, preworkout: false, preworkoutStim: false, preworkoutNonStim: false })
  expect(await screen.findByText('コンディション 3 ・ギアなし ・プレワークなし')).toBeInTheDocument()
})

it('offers ten levels with the memo right below them', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  const levels = screen.getAllByRole('button', { pressed: false }).filter((b) => /^\d+$/.test(b.textContent ?? ''))
  expect(levels.map((b) => b.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
  // 並び: コンディション → メモ → ギア
  const memo = screen.getByLabelText('メモ')
  expect(levels[9].compareDocumentPosition(memo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(memo.compareDocumentPosition(screen.getByRole('switch', { name: 'ギア' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

it('records the start time when the memo is first written on the record screen', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 15, 18, 42))
  render(<ConditionCard userId="u1" workoutId="w1" autoStart />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  expect(screen.getByText('開始時刻')).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('メモ'), '寝不足')
  expect(screen.getByText('開始 18:42')).toBeInTheDocument()
  vi.setSystemTime(new Date(2026, 11, 15, 19, 0))
  await userEvent.type(screen.getByLabelText('メモ'), 'で6')
  expect(screen.getByText('開始 18:42')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(saveWorkoutCondition.mock.calls[0][1].startedAt).toBe(new Date(2026, 11, 15, 18, 42).toISOString())
  expect(await screen.findByText(/開始 18:42/)).toBeInTheDocument()
  vi.useRealTimers()
})

it('does not fill the start time when editing history, but it can be set by hand', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" day="2026-12-01" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.type(screen.getByLabelText('メモ'), 'あとで書いた')
  expect(screen.getByText('開始時刻')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('トレーニング開始時刻'), { target: { value: '07:15' } })
  expect(screen.getByText('開始 7:15')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(saveWorkoutCondition.mock.calls[0][1].startedAt).toBe(new Date(2026, 11, 1, 7, 15).toISOString())
})

it('asks for the preworkout type only after it is switched on, and clears it when switched off', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  expect(screen.queryByRole('group', { name: 'プレワークアウトの種類' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('switch', { name: 'プレワークアウト' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'ノンスティム' }))
  expect(screen.getByRole('checkbox', { name: 'ノンスティム' })).toBeChecked()
  await userEvent.click(screen.getByRole('switch', { name: 'プレワークアウト' }))
  await userEvent.click(screen.getByRole('switch', { name: 'プレワークアウト' }))
  expect(screen.getByRole('checkbox', { name: 'ノンスティム' })).not.toBeChecked()
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  // 種類を選ばない「あり」も残せる
  expect(saveWorkoutCondition).toHaveBeenCalledWith('w1', { ...EMPTY_CONDITION, gear: false, preworkout: true, preworkoutStim: false, preworkoutNonStim: false })
  expect(await screen.findByText('ギアなし ・プレワーク あり')).toBeInTheDocument()
})

it('offers the added gear types', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.click(screen.getByRole('switch', { name: 'ギア' }))
  expect(screen.getAllByRole('checkbox').map((c) => c.textContent)).toEqual([
    'ベルト', 'パワーベルト', 'リストラップ', 'エルボースリーブ', 'ニースリーブ', 'リフティングシューズ', 'リフティングストラップ', 'チョーク', 'スーツ・シングレット',
  ])
  await userEvent.click(screen.getByRole('checkbox', { name: 'リフティングストラップ' }))
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(saveWorkoutCondition.mock.calls[0][1].gearItems).toEqual(['lifting_straps'])
})
