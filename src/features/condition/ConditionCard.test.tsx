import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ConditionCard } from './ConditionCard'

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
  await userEvent.type(screen.getByLabelText('メモ'), '肩に違和感')
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(ensureWorkout).toHaveBeenCalled()
  expect(saveWorkoutCondition).toHaveBeenCalledWith('w1', { condition: 4, gear: true, gearItems: ['belt'], preworkout: true, note: '肩に違和感' })
  expect(await screen.findByText('コンディション 4 ・ギア ベルト ・プレワークあり ・メモあり')).toBeInTheDocument()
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
  expect(screen.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'false')
})

it('saves a switch that was left off as なし', async () => {
  render(<ConditionCard userId="u1" workoutId="w1" />)
  await userEvent.click(screen.getByRole('button', { name: /今日のコンディション/ }))
  await userEvent.click(screen.getByRole('button', { name: '3' }))
  await userEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(saveWorkoutCondition).toHaveBeenCalledWith('w1', { condition: 3, gear: false, gearItems: [], preworkout: false, note: '' })
  expect(await screen.findByText('コンディション 3 ・ギアなし ・プレワークなし')).toBeInTheDocument()
})
