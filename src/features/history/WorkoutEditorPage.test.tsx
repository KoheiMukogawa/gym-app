import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { WorkoutEditorPage } from './WorkoutEditorPage'
import { ToastProvider } from '../../components/ui/Toast'

// Page tests isolate draft/save behavior; real wheels are covered by WheelNumber tests and browser flows.
vi.mock('../../components/ui/WheelNumber', () => ({
  WheelNumber: ({ label, unit, value, min, onEnter }: { label: string; unit: string; value: number; min: number; onEnter: (value: number) => void }) => {
    const [draft, setDraft] = useState(String(value))
    return <input aria-label={unit === 'kg' ? label + '（kg）' : label} type="number" step={unit === 'kg' ? 0.1 : 1} value={draft} min={min} onChange={event => {
      setDraft(event.target.value)
      if (event.target.value.trim()) onEnter(Number(event.target.value))
    }} />
  },
}))

const api = vi.hoisted(() => ({
  fetchEditableWorkout: vi.fn(), findWorkoutOnDate: vi.fn(), createDatedWorkout: vi.fn(),
  updateWorkoutSet: vi.fn(), removeWorkoutSet: vi.fn(), removeWorkout: vi.fn(),
  fetchExercises: vi.fn(), createExercise: vi.fn(), saveEditableSet: vi.fn(), deleteWorkoutIfEmpty: vi.fn(), fetchPreviousWorkout: vi.fn(),
}))
vi.mock('./editorQueries', () => api)
vi.mock('../exercises/queries', () => api)
vi.mock('../workout-log/queries', () => api)
vi.mock('../routines/queries', () => ({
  cachedExerciseOrder: () => undefined, cachedExerciseVisibility: () => undefined,
  fetchExerciseOrder: async () => [], saveExerciseOrder: vi.fn(),
  fetchExerciseVisibility: async () => ({ addedIds: [], hiddenIds: [] }), saveExerciseVisibility: vi.fn(),
}))
vi.mock('../profile/bodyweightQueries', () => ({ fetchBodyweightLogs: async () => [{ recorded_on: '2019-01-01', bodyweight_kg: 70 }] }))
vi.mock('../auth/SessionProvider', () => ({ useSession: () => ({ userId: 'u1' }) }))
const EXERCISE = { id: 'bench', name: 'ベンチプレス', name_normalized: 'ベンチプレス', muscle_group: 'chest', is_preset: true, created_by: null }
const SET = { id: 's1', workout_id: 'w1', exercise_id: 'bench', set_index: 1, weight_kg: 80, reps: 8, created_at: '2020-01-02T12:00:00Z' }
const WORKOUT = { id: 'w1', user_id: 'u1', performed_at: '2020-01-02T12:00:00Z', workout_sets: [SET] }
function setup(path = '/history/w1') {
  render(<MemoryRouter initialEntries={[path]}><ToastProvider><Routes>
    <Route path="/history/new" element={<WorkoutEditorPage />} />
    <Route path="/history/:workoutId" element={<WorkoutEditorPage />} />
    <Route path="/history" element={<div>履歴に戻りました</div>} />
  </Routes></ToastProvider></MemoryRouter>)
  return userEvent.setup()
}
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  api.fetchExercises.mockResolvedValue([EXERCISE])
  api.fetchEditableWorkout.mockResolvedValue(WORKOUT)
  api.updateWorkoutSet.mockResolvedValue(undefined)
  api.createDatedWorkout.mockResolvedValue(undefined)
  api.findWorkoutOnDate.mockResolvedValue(null)
  api.saveEditableSet.mockResolvedValue(undefined)
  api.fetchPreviousWorkout.mockResolvedValue(null)
})
describe('WorkoutEditorPage', () => {
  it('shows estimated RM and reference values on saved history rows', async () => {
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [SET, { ...SET, id: 's2', reps: 14, set_index: 2 }] })
    setup()
    expect(await screen.findByText('推定1RM 99.3')).toBeVisible()
    expect(screen.getByText('推定1RM 117.3')).toBeVisible()
    expect(screen.getByText('参考値')).toBeVisible()
  })
  it('adds from an exercise card in the bottom dock, retaining drafts and failed saves', async () => {
    api.fetchExercises.mockResolvedValue([EXERCISE, { ...EXERCISE, id: 'row', name: 'シーテッドロウ' }])
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [SET,
      { ...SET, id: 's2', set_index: 2, weight_kg: 85, reps: 5 },
      { ...SET, id: 'r1', exercise_id: 'row', weight_kg: 60, reps: 12 },
    ] })
    api.saveEditableSet.mockRejectedValueOnce(new Error('network')).mockResolvedValue(undefined)
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'ベンチプレスにセットを追加' }))
    const card = screen.getByRole('heading', { name: 'ベンチプレス' }).closest('section')!
    const dock = screen.getByRole('region', { name: 'セット入力' })
    expect(within(card).queryByLabelText('重量（kg）')).not.toBeInTheDocument()
    expect(within(dock).getByLabelText('重量（kg）')).toHaveValue(85)
    expect(within(dock).getByLabelText('回数')).toHaveValue(5)
    await user.clear(screen.getByLabelText('重量（kg）'))
    await user.type(screen.getByLabelText('重量（kg）'), '87.5')
    await user.click(screen.getByRole('button', { name: 'シーテッドロウにセットを追加' }))
    expect(screen.getByLabelText('重量（kg）')).toHaveValue(60)
    await user.click(screen.getByRole('button', { name: 'ベンチプレスにセットを追加' }))
    expect(screen.getByLabelText('重量（kg）')).toHaveValue(87.5)
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByLabelText('重量（kg）')).toHaveValue(87.5)
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await waitFor(() => expect(api.saveEditableSet).toHaveBeenLastCalledWith('w1', expect.objectContaining({ exercise_id: 'bench', set_index: 3, weight_kg: 87.5, reps: 5 }), 0))
    const addedId = api.saveEditableSet.mock.lastCall![1].id
    expect(document.getElementById(`history-set-${addedId}`)).toHaveClass('outline-accent')
    expect(screen.queryByText('追加しました')).not.toBeInTheDocument()
    expect(api.updateWorkoutSet).not.toHaveBeenCalled()
    expect(api.createDatedWorkout).not.toHaveBeenCalled()
  })
  it('switches directly between sets and retains each unsaved input', async () => {
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [SET, { ...SET, id: 's2', weight_kg: 60, set_index: 2 }] })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /80kg 8回を編集/ }))
    await user.clear(screen.getByLabelText('重量（kg）'))
    await user.type(screen.getByLabelText('重量（kg）'), '85')
    await user.click(screen.getByRole('button', { name: /60kg 8回を編集/ }))
    expect(screen.getByLabelText('重量（kg）')).toHaveValue(60)
    await user.clear(screen.getByLabelText('回数'))
    await user.type(screen.getByLabelText('回数'), '12')
    await user.click(screen.getByRole('button', { name: /80kg 8回を編集/ }))
    expect(screen.getByLabelText('重量（kg）')).toHaveValue(85)
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByRole('button', { name: /85kg 8回を編集/ })
    await user.click(screen.getByRole('button', { name: /60kg 8回を編集/ }))
    expect(screen.getByLabelText('回数')).toHaveValue(12)
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(() => expect(api.updateWorkoutSet).toHaveBeenLastCalledWith('w1', expect.objectContaining({ id: 's2', weight_kg: 60, reps: 12 }), expect.any(Number)))
  })
  it('shows the previous record of the exercise being entered, from before the edited day', async () => {
    api.fetchExercises.mockResolvedValue([EXERCISE, { ...EXERCISE, id: 'row', name: 'シーテッドロウ' }])
    api.fetchPreviousWorkout.mockImplementation(async (_user: string, exerciseId: string) => ({
      performed_at: '2019-12-28T03:00:00Z',
      sets: [{ id: 'p1', exercise_id: exerciseId, set_index: 1, weight_kg: exerciseId === 'bench' ? 77.5 : 55, reps: 6 }],
    }))
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'ベンチプレスにセットを追加' }))
    const card = screen.getByRole('heading', { name: 'ベンチプレス' }).closest('section')!
    expect((await within(card).findAllByText(/77\.5kg × 6回/))[0]).toBeVisible()
    expect(api.fetchPreviousWorkout).toHaveBeenLastCalledWith('u1', 'bench', '2020-01-02')
    // この日まだやっていない種目に変えても、その種目の前回を出す
    await user.click(screen.getByRole('button', { name: /種目を変更/ }))
    expect(screen.queryByLabelText('前回の記録')).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'シーテッドロウ' }))
    expect((await screen.findAllByText(/55kg × 6回/))[0]).toBeVisible()
    expect(screen.queryAllByText(/77\.5kg × 6回/)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByLabelText('前回の記録')).not.toBeInTheDocument()
  })
  it('updates a past set without creating another workout', async () => {
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /80kg 8回を編集/ }))
    const weight = screen.getByRole('spinbutton', { name: '重量（kg）' })
    await user.clear(weight); await user.type(weight, '82.5')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(() => expect(api.updateWorkoutSet).toHaveBeenCalledWith('w1', expect.objectContaining({ id: 's1', weight_kg: 82.5 }), expect.any(Number)))
    expect(api.createDatedWorkout).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /82.5kg 8回を編集/ })).toBeInTheDocument()
  })
  it('docks the set form at the bottom, with its errors, only while a set is edited', async () => {
    api.updateWorkoutSet.mockRejectedValueOnce(new Error('network'))
    const user = setup()
    await screen.findByRole('button', { name: /80kg 8回を編集/ })
    expect(screen.queryByRole('region', { name: 'セット入力' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /80kg 8回を編集/ }))
    const dock = screen.getByRole('region', { name: 'セット入力' })
    expect(within(dock).getByRole('button', { name: '変更を保存' })).toBeInTheDocument()
    expect(within(dock).getByRole('button', { name: 'キャンセル' })).toBeInTheDocument()
    await user.click(within(dock).getByRole('button', { name: '変更を保存' }))
    expect(await within(dock).findByRole('alert')).toBeInTheDocument()
    await user.click(within(dock).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('region', { name: 'セット入力' })).not.toBeInTheDocument()
  })

  it('saves a failed set with zero reps', async () => {
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /80kg 8回を編集/ }))
    const reps = screen.getByLabelText('回数')
    expect(reps).toHaveAttribute('min', '0')
    await user.clear(reps); await user.type(reps, '0')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(() => expect(api.updateWorkoutSet).toHaveBeenCalledWith('w1', expect.objectContaining({ id: 's1', reps: 0 }), expect.any(Number)))
  })

  it('starts a new set from the last lifted reps, not from a failed set', async () => {
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [SET, { ...SET, id: 's2', set_index: 2, weight_kg: 100, reps: 0 }] })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: '種目を追加' }))
    await user.click(await screen.findByRole('button', { name: 'ベンチプレス' }))
    expect(screen.getByRole('spinbutton', { name: '重量（kg）' })).toHaveValue(100)
    expect(screen.getByLabelText('回数')).toHaveValue(8)
  })

  it('retains input on failed save and permits retry', async () => {
    api.updateWorkoutSet.mockRejectedValueOnce(new Error('network'))
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /80kg 8回を編集/ }))
    const reps = screen.getByRole('spinbutton', { name: '回数' })
    await user.clear(reps); await user.type(reps, '9')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(reps).toHaveValue(9)
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByRole('button', { name: /80kg 9回を編集/ })).toBeInTheDocument()
  })
  it('creates a backdated record only when the first set is saved and retries the same set ID', async () => {
    api.saveEditableSet.mockRejectedValueOnce(new Error('network'))
    api.fetchEditableWorkout.mockImplementation(async (_user, id) => ({ ...WORKOUT, id, performed_at: '2020-02-03T12:00:00Z', workout_sets: [{ ...SET, weight_kg: 20, reps: 10 }] }))
    const user = setup('/history/new?date=2020-02-03')
    await user.click(await screen.findByRole('button', { name: 'ベンチプレス' }))
    // The date comes from the history link, so there is no title or date field.
    expect(screen.queryByRole('heading', { name: '日付を選んで記録' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('トレーニング日')).not.toBeInTheDocument()
    expect(api.createDatedWorkout).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await screen.findByRole('button', { name: /20kg 10回を編集/ })
    expect(api.createDatedWorkout).toHaveBeenCalledTimes(1)
    expect(api.createDatedWorkout).toHaveBeenCalledWith('u1', expect.any(String), '2020-02-03')
    expect(api.saveEditableSet.mock.calls[0][1].id).toBe(api.saveEditableSet.mock.calls[1][1].id)
  })
  it('adds to the existing record for that day instead of creating a second one', async () => {
    api.findWorkoutOnDate.mockResolvedValue('w-day')
    api.fetchEditableWorkout.mockImplementation(async (_user, id) => ({ ...WORKOUT, id, performed_at: '2020-02-03T12:00:00Z', workout_sets: [{ ...SET, weight_kg: 20, reps: 10 }] }))
    const user = setup('/history/new?date=2020-02-03')
    await user.click(await screen.findByRole('button', { name: 'ベンチプレス' }))
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await screen.findByRole('button', { name: /20kg 10回を編集/ })
    expect(api.findWorkoutOnDate).toHaveBeenCalledWith('u1', '2020-02-03')
    expect(api.createDatedWorkout).not.toHaveBeenCalled()
    expect(api.saveEditableSet).toHaveBeenCalledWith('w-day', expect.objectContaining({ exercise_id: 'bench', set_index: 2 }), expect.any(Number))
  })
  it('does not expose editing controls for another user or missing record', async () => {
    api.fetchEditableWorkout.mockResolvedValue(null)
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('編集できません')
    expect(screen.queryByLabelText('トレーニング日')).not.toBeInTheDocument()
    expect(api.fetchEditableWorkout).toHaveBeenCalledWith('u1', 'w1')
  })
  it('shows the workout date as the heading and preserves a failed deletion', async () => {
    api.removeWorkoutSet.mockRejectedValue(new Error('network'))
    const user = setup()
    expect(await screen.findByRole('heading', { name: '2020年1月2日' })).toBeVisible()
    expect(screen.queryByLabelText('トレーニング日')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '日付の変更を保存' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /80kg 8回を削除/ }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /80kg 8回を編集/ })).toBeInTheDocument()
  })
  it('groups sets under one heading per exercise and deletes a set without a confirm dialog', async () => {
    api.removeWorkoutSet.mockResolvedValue(undefined)
    const confirm = vi.spyOn(window, 'confirm')
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [
      SET, { ...SET, id: 's2', weight_kg: 60, set_index: 2, created_at: '2020-01-02T12:01:00Z' },
    ] })
    const user = setup()
    await screen.findByRole('button', { name: /60kg 8回を編集/ })
    expect(screen.getAllByRole('heading', { name: 'ベンチプレス' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /60kg 8回を削除/ }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /60kg 8回を編集/ })).not.toBeInTheDocument())
    expect(api.removeWorkoutSet).toHaveBeenCalledWith('w1', 's2')
    expect(confirm).not.toHaveBeenCalled()
    confirm.mockRestore()
  })
  it('removes the empty workout and returns to that day when its last set is deleted', async () => {
    api.removeWorkoutSet.mockResolvedValue(undefined)
    api.deleteWorkoutIfEmpty.mockResolvedValue(true)
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /80kg 8回を削除/ }))
    // Otherwise history keeps a "0セット" workout for this day.
    await waitFor(() => expect(api.deleteWorkoutIfEmpty).toHaveBeenCalledWith('w1'))
    expect(await screen.findByText('履歴に戻りました')).toBeInTheDocument()
  })
  it('keeps the workout while other sets remain', async () => {
    api.removeWorkoutSet.mockResolvedValue(undefined)
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [
      SET, { ...SET, id: 's2', weight_kg: 60, set_index: 2, created_at: '2020-01-02T12:01:00Z' },
    ] })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /60kg 8回を削除/ }))
    await waitFor(() => expect(api.removeWorkoutSet).toHaveBeenCalledWith('w1', 's2'))
    expect(api.deleteWorkoutIfEmpty).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /80kg 8回を編集/ })).toBeInTheDocument()
  })
  it('lets bodyweight exercises take an assisted (negative) load', async () => {
    const CHIN = { ...EXERCISE, id: 'chin', name: 'チンニング', name_normalized: 'チンニング', is_bodyweight: true }
    api.fetchExercises.mockResolvedValue([EXERCISE, CHIN])
    api.fetchEditableWorkout.mockResolvedValue({ ...WORKOUT, workout_sets: [{ ...SET, exercise_id: 'chin', weight_kg: 0 }] })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: /チンニング 自重 8回を編集/ }))
    const added = screen.getByRole('spinbutton', { name: '加重（kg）' })
    await user.clear(added); await user.type(added, '-20')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(() => expect(api.updateWorkoutSet).toHaveBeenCalledWith('w1', expect.objectContaining({ weight_kg: -20 }), expect.any(Number)))
    expect(await screen.findByRole('button', { name: /チンニング −20kg 8回を編集/ })).toBeInTheDocument()
  })
})
