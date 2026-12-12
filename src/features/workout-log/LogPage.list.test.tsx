import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LogPage } from './LogPage'
import { ToastProvider } from '../../components/ui/Toast'
import { loadDraft, saveDraft } from './persistence'
import { saveInputMode } from './inputMode'
import type { Exercise } from '../../lib/types'
vi.mock('../routines/queries', async (original) => ({
  ...await original<typeof import('../routines/queries')>(),
  fetchRoutines: async () => [], fetchExerciseOrder: async () => [],
  fetchExerciseVisibility: async () => ({ addedIds: [], hiddenIds: [] }),
}))

const USER = 'user-1'

const { createWorkout, saveSet, deleteWorkoutIfEmpty, deleteSet, fetchUserSetHistory, fetchTodayWorkout, updateSetNote, fetchPreviousWorkout } = vi.hoisted(
  () => ({
    updateSetNote: vi.fn(),
    fetchPreviousWorkout: vi.fn(),
    fetchTodayWorkout: vi.fn(),
    createWorkout: vi.fn(),
    saveSet: vi.fn(),
    deleteWorkoutIfEmpty: vi.fn(),
    deleteSet: vi.fn(),
    fetchUserSetHistory: vi.fn(),
  }),
)

const { saveEditableSet, removeWorkoutSet } = vi.hoisted(() => ({ saveEditableSet: vi.fn(), removeWorkoutSet: vi.fn() }))
vi.mock('../history/editorQueries', () => ({ saveEditableSet, removeWorkoutSet }))

vi.mock('./queries', () => ({
  createWorkout,
  saveSet,
  deleteWorkoutIfEmpty,
  deleteSet,
  fetchUserSetHistory,
  fetchTodayWorkout,
  updateSetNote,
  fetchPreviousWorkout,
}))

const { fetchExercises, createExercise, fetchRecentExerciseIds } = vi.hoisted(() => ({
  fetchExercises: vi.fn(),
  createExercise: vi.fn(),
  fetchRecentExerciseIds: vi.fn(),
}))

vi.mock('../exercises/queries', () => ({
  fetchExercises,
  createExercise,
  fetchRecentExerciseIds,
}))

const { fetchBodyweightLogs, saveBodyweight } = vi.hoisted(() => ({
  fetchBodyweightLogs: vi.fn(),
  saveBodyweight: vi.fn(),
}))
vi.mock('../profile/bodyweightQueries', async (original) => ({
  ...await original<typeof import('../profile/bodyweightQueries')>(),
  fetchBodyweightLogs,
  saveBodyweight,
}))

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }))
vi.mock('../auth/SessionProvider', () => ({ useSession }))

const { navigate, route } = vi.hoisted(() => ({ navigate: vi.fn(), route: { pathname: '/', state: null as unknown } }))
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate, useLocation: () => ({ ...route }), Link: ({ to, children, state: _state, ...props }: { to: string, children: React.ReactNode, state?: unknown }) => <a href={to} {...props}>{children}</a> }))

const BENCH: Exercise = {
  id: 'bench',
  name: 'ベンチプレス',
  name_normalized: 'ベンチプレス',
  muscle_group: 'chest',
  is_preset: true,
  created_by: null,
  created_at: '2026-08-01T00:00:00Z',
}

function renderLogPage() {
  return render(
    <ToastProvider>
      <LogPage />
    </ToastProvider>,
  )
}

/** ピッカーを飛ばして記録画面から始めるための下書きを仕込む */
function seedDraftWithExercise() {
  saveDraft(USER, {
    state: { currentExerciseId: 'bench', weight_kg: 80, reps: 8, sets: [] },
    workoutId: null,
    status: {},
  })
}

// jsdom does not implement the modal top layer.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

describe('LogPage list input', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    route.pathname = '/'
    route.state = null
    useSession.mockReturnValue({ userId: USER, profile: null, loading: false, signOut: vi.fn(), refreshProfile: vi.fn() })
    fetchExercises.mockResolvedValue([BENCH])
    fetchRecentExerciseIds.mockResolvedValue([])
    fetchUserSetHistory.mockResolvedValue([])
    fetchPreviousWorkout.mockResolvedValue(null)
    fetchTodayWorkout.mockResolvedValue(null)
    fetchBodyweightLogs.mockResolvedValue([])
    createWorkout.mockResolvedValue({ id: 'w1' })
    saveEditableSet.mockResolvedValue(undefined)
    removeWorkoutSet.mockResolvedValue(undefined)
    deleteWorkoutIfEmpty.mockResolvedValue(false)
    saveInputMode(USER, 'list')
  })

  it('goes back to today\'s record, not home, when the history entry of the input screen is popped', async () => {
    seedDraftWithExercise()
    route.pathname = '/log'
    // A real router puts the pushed state into the location right away.
    navigate.mockImplementation((_to: unknown, options?: { state?: unknown }) => { if (options?.state) route.state = options.state })
    const view = render(<ToastProvider><LogPage /></ToastProvider>)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/log', { state: { recEdit: true } }))
    // Swiping back removes the state while staying on /log.
    route.state = null
    view.rerender(<ToastProvider><LogPage /></ToastProvider>)
    expect(await screen.findByRole('button', { name: 'ホームに戻る' })).toBeVisible()
    expect(screen.queryByLabelText('1セット目の重さ')).toBeNull()
  })

  it('goes back to today\'s record when the history entry of the exercise picker is popped', async () => {
    seedDraftWithExercise()
    route.pathname = '/log'
    navigate.mockImplementation((to: unknown, options?: { state?: unknown }) => { route.state = to === -1 ? null : options?.state ?? route.state })
    const view = render(<ToastProvider><LogPage /></ToastProvider>)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await user.click(await screen.findByRole('button', { name: '種目を追加' }))
    await screen.findByRole('heading', { name: '種目を選択' })
    await waitFor(() => expect(route.state).toEqual({ recEdit: true }))
    view.rerender(<ToastProvider><LogPage /></ToastProvider>)
    // Swiping back removes the state while staying on /log.
    route.state = null
    view.rerender(<ToastProvider><LogPage /></ToastProvider>)
    expect(await screen.findByRole('button', { name: 'ホームに戻る' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: '種目を選択' })).toBeNull()
  })

  it('saves the typed rows when the next set is added, then lists them in today\'s summary', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    // Adding the next row saves the finished set right away.
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: '2セット目の重さを上の行から写す' }))
    expect(screen.getByLabelText('2セット目の重さ')).toHaveValue('100')
    await user.type(screen.getByLabelText('2セット目の回数'), '3')
    await user.type(screen.getByLabelText('2セット目のメモ'), '補助あり{Enter}2回だけ')
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(2))
    expect(await screen.findByLabelText('3セット目の重さ')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await screen.findByRole('region', { name: '今日の記録' })
    expect(saveEditableSet).toHaveBeenCalledTimes(2)
    // The untouched third row is empty, so it is not saved.
    expect(saveEditableSet.mock.calls.map(([wid, set]) => [wid, set.set_index, set.weight_kg, set.reps, set.note ?? null]))
      .toEqual([['w1', 1, 100, 5, null], ['w1', 2, 100, 3, '補助あり\n2回だけ']])
    expect(await screen.findByRole('region', { name: '今日の記録' })).toHaveTextContent('補助あり')
    expect(screen.queryByText('合計セット数')).toBeNull()
    // Sets are deleted by swiping, as on the dial screen (the hidden delete button behind the row).
    deleteSet.mockResolvedValue(undefined)
    await user.click(screen.getByRole('button', { name: 'ベンチプレス 1セット目を削除' }))
    await waitFor(() => expect(deleteSet).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('region', { name: '今日の記録' })).not.toHaveTextContent('100.0 kg5 回')
    expect(screen.queryByText('次はどの種目？')).toBeNull()
    await user.click(screen.getByRole('button', { name: '種目を追加' }))
    expect(screen.getByRole('region', { name: '胸の種目' })).toHaveTextContent('ベンチプレス')
    await user.click(screen.getByRole('button', { name: '戻る' }))
    expect(screen.queryByRole('button', { name: '記録を終了' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'ホームに戻る' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'))
    expect(loadDraft(USER)).toBeNull()
  })

  it('keeps typed rows on the phone without signal and sends them, edits and deletions once it is back', async () => {
    let online = false
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
    saveDraft(USER, {
      state: { currentExerciseId: 'bench', weight_kg: 80, reps: 8, sets: [
        { id: 'kept', exercise_id: 'bench', set_index: 1, weight_kg: 60, reps: 10 },
        { id: 'gone', exercise_id: 'bench', set_index: 2, weight_kg: 60, reps: 8 },
      ] },
      workoutId: 'w1',
      status: {},
    })
    const user = userEvent.setup()
    renderLogPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('つながったら自動で送ります')
    // 1行目を打ち直し、2行目を消し、＋で足した行に新しいセットを打つ
    const firstReps = await screen.findByLabelText('1セット目の回数')
    await user.clear(firstReps)
    await user.type(firstReps, '12')
    await user.clear(screen.getByLabelText('2セット目の重さ'))
    await user.clear(screen.getByLabelText('2セット目の回数'))
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await user.type(await screen.findByLabelText('2セット目の重さ'), '70')
    await user.type(screen.getByLabelText('2セット目の回数'), '6')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))

    // 電波がなくても今日の記録に戻れて、送れていないセットに「未送信」と出る
    await screen.findByRole('region', { name: '今日の記録' })
    expect(screen.getAllByText('未送信')).toHaveLength(2)
    expect(saveEditableSet).not.toHaveBeenCalled()
    expect(removeWorkoutSet).not.toHaveBeenCalled()
    // 消した2行目に打ち直したので、その行は消さずに新しい値で上書きする
    expect(loadDraft(USER)?.outbox).toEqual({ deletes: [], edits: ['kept', 'gone'] })

    online = true
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(2))
    expect(removeWorkoutSet).not.toHaveBeenCalled()
    expect(saveEditableSet.mock.calls.map(([wid, set]) => [wid, set.weight_kg, set.reps])).toEqual([['w1', 60, 12], ['w1', 70, 6]])
    await waitFor(() => expect(screen.queryByText('未送信')).toBeNull())
    expect(loadDraft(USER)?.outbox).toEqual({ deletes: [], edits: [] })
    onLine.mockRestore()
  })

  it('removes a set swiped away without signal and deletes it once the signal is back', async () => {
    let online = false
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
    saveDraft(USER, {
      state: { currentExerciseId: null, weight_kg: 80, reps: 8, sets: [
        { id: 'a', exercise_id: 'bench', set_index: 1, weight_kg: 60, reps: 10 },
        { id: 'b', exercise_id: 'bench', set_index: 2, weight_kg: 60, reps: 8 },
      ] },
      workoutId: 'w1',
      status: {},
    })
    const user = userEvent.setup()
    renderLogPage()
    await user.click(await screen.findByRole('button', { name: 'ベンチプレス 2セット目を削除' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ベンチプレス 2セット目を削除' })).toBeNull())
    expect(deleteSet).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
    expect(loadDraft(USER)?.outbox?.deletes).toEqual(['b'])
    online = true
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(removeWorkoutSet).toHaveBeenCalledWith('w1', 'b'))
    await waitFor(() => expect(loadDraft(USER)?.outbox?.deletes).toEqual([]))
    onLine.mockRestore()
  })

  it('names unsent changes before finishing without signal', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await screen.findByText('未送信')
    await user.click(screen.getByRole('button', { name: 'ホームに戻る' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining('まだ送れていないセットが1件')))
    expect(navigate).not.toHaveBeenCalled()
    confirm.mockRestore()
    onLine.mockRestore()
  })

  it('saves nothing for an exercise opened and left without typing', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await screen.findByLabelText('1セット目の重さ')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    expect(await screen.findByRole('region', { name: '胸の種目' })).toBeInTheDocument()
    expect(saveEditableSet).not.toHaveBeenCalled()
    expect(createWorkout).not.toHaveBeenCalled()
  })

  it('copies the previous workout into the rows', async () => {
    seedDraftWithExercise()
    fetchPreviousWorkout.mockResolvedValue({ performed_at: '2026-10-09T03:00:00Z', sets: [
      { id: 'p1', exercise_id: 'bench', set_index: 1, weight_kg: 80, reps: 8 },
      { id: 'p2', exercise_id: 'bench', set_index: 2, weight_kg: 85, reps: 5, note: '補助あり' },
    ] })
    const user = userEvent.setup()
    renderLogPage()
    await user.click(await screen.findByRole('button', { name: '1セット目の重さを前回から写す' }))
    expect(screen.getByLabelText('1セット目の重さ')).toHaveValue('80')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: '前回の記録を写す' }))
    expect(confirm).toHaveBeenCalledWith('入力中のセットを前回の記録で置き換えますか？')
    expect(screen.getByLabelText('2セット目の重さ')).toHaveValue('85')
    expect(screen.getByLabelText('2セット目のメモ')).toHaveValue('補助あり')
  })

  it('clears a number with the cross button', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.click(screen.getByRole('button', { name: '1セット目の重さを消す' }))
    expect(screen.getByLabelText('1セット目の重さ')).toHaveValue('')
    expect(screen.getByLabelText('1セット目の重さ')).toHaveFocus()
  })

  it('records in pounds and saves kilograms', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await user.click(screen.getByRole('radio', { name: 'lbs' }))
    expect(screen.getByLabelText('1セット目の重さ')).toHaveValue('220.5')
    await user.clear(screen.getByLabelText('1セット目の重さ'))
    await user.type(screen.getByLabelText('1セット目の重さ'), '225')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(1))
    expect(saveEditableSet.mock.calls[0][1]).toMatchObject({ weight_kg: 102.1, reps: 5 })
    expect(localStorage.getItem(`glog:weight-unit:${USER}`)).toBe('lbs')
  })

  it('keeps a row with only the weight when leaving, and brings it back on reopening', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    await user.type(await screen.findByLabelText('2セット目の重さ'), '110')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    const summary = await screen.findByRole('region', { name: '今日の記録' })
    expect(summary).toHaveTextContent('入力途中')
    expect(saveEditableSet).toHaveBeenCalledTimes(1)
    // The held row survives a reload through the draft.
    expect(loadDraft(USER)?.heldRows?.bench).toMatchObject([{ weight: '110', reps: '' }])

    await user.click(screen.getByRole('button', { name: 'ベンチプレスの記録を開く' }))
    expect(await screen.findByLabelText('2セット目の重さ')).toHaveValue('110')
    await user.type(screen.getByLabelText('2セット目の回数'), '3')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(2))
    expect(saveEditableSet.mock.calls[1][1]).toMatchObject({ set_index: 2, weight_kg: 110, reps: 3 })
    expect(await screen.findByRole('region', { name: '今日の記録' })).not.toHaveTextContent('入力途中')
  })

  it('asks before finishing with a row that has only the weight', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    expect(await screen.findByRole('region', { name: '今日の記録' })).toHaveTextContent('入力途中')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await user.click(screen.getByRole('button', { name: 'ホームに戻る' }))
    expect(confirm).toHaveBeenCalledWith('重量か回数が入っていないセットが1件あります。記録せずに終了しますか？')
    expect(navigate).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('does not add a row while a value is out of range', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '2.5')
    await user.click(screen.getByRole('button', { name: 'セットを追加' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByLabelText('4セット目の重さ')).toBeNull()
    expect(saveEditableSet).not.toHaveBeenCalled()
  })

  it('opens a new exercise with three empty rows', async () => {
    seedDraftWithExercise()
    renderLogPage()
    expect(await screen.findByLabelText('3セット目の重さ')).toHaveValue('')
    expect(screen.queryByLabelText('4セット目の重さ')).toBeNull()
  })

  it('updates only changed sets and deletes removed rows of today\'s workout', async () => {
    fetchTodayWorkout.mockResolvedValue({ id: 'w1', sets: [
      { id: 's1', exercise_id: 'bench', set_index: 1, weight_kg: 60, reps: 10 },
      { id: 's2', exercise_id: 'bench', set_index: 2, weight_kg: 70, reps: 5 },
    ] })
    const user = userEvent.setup()
    renderLogPage()
    await user.click(await screen.findByRole('button', { name: 'ベンチプレスの記録を開く' }))
    expect(await screen.findByLabelText('2セット目の重さ')).toHaveValue('70')
    await user.clear(screen.getByLabelText('2セット目の重さ'))
    await user.type(screen.getByLabelText('2セット目の重さ'), '72.5')
    await user.click(screen.getByRole('button', { name: 'ベンチプレス 1セット目を削除' }))
    expect(screen.queryByRole('button', { name: '記録を終了' })).toBeNull()
    await user.click(screen.getByRole('button', { name: '今日の記録に戻る' }))
    await user.click(await screen.findByRole('button', { name: 'ホームに戻る' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'))
    expect(removeWorkoutSet).toHaveBeenCalledWith('w1', 's1')
    expect(saveEditableSet).toHaveBeenCalledTimes(1)
    expect(saveEditableSet.mock.calls[0][1]).toMatchObject({ id: 's2', set_index: 1, weight_kg: 72.5, reps: 5 })
  })

  it('saves the rows when the app goes to the background', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(1))
    vi.restoreAllMocks()
  })

  it('saves the rows and shows the dial when the mode is changed from the menu', async () => {
    seedDraftWithExercise()
    const user = userEvent.setup()
    renderLogPage()
    await user.type(await screen.findByLabelText('1セット目の重さ'), '100')
    await user.type(screen.getByLabelText('1セット目の回数'), '5')
    act(() => saveInputMode(USER, 'dial'))
    expect(await screen.findByLabelText('重量をスクロールで選択')).toBeInTheDocument()
    await waitFor(() => expect(saveEditableSet).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('radiogroup', { name: '入力方法' })).toBeNull()
  })

  it('asks people who signed up after the release to choose the input method', async () => {
    localStorage.clear()
    useSession.mockReturnValue({ userId: USER, profile: { id: USER, display_name: 'a', created_at: '2026-11-01T00:00:00Z' }, loading: false, signOut: vi.fn(), refreshProfile: vi.fn() })
    const user = userEvent.setup()
    renderLogPage()
    await screen.findByText('記録の入れ方を選んでください')
    await user.click(screen.getByRole('button', { name: /^一覧/ }))
    await waitFor(() => expect(screen.queryByText('記録の入れ方を選んでください')).toBeNull())
    expect(localStorage.getItem(`glog:log-input-mode:${USER}`)).toBe('list')
  })
})
