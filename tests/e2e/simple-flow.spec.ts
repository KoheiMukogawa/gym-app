import { expect, test, type Page, type Locator } from '@playwright/test'
import { enterWheelValue, nudgeWheel } from './wheel'
import { buttonIdFor } from '../../src/features/admin/buttonIds'

async function slideDial(page: Page, direction: 'up' | 'down', dialId = 'recording-dials') {
  const handle = page.getByRole('button', { name: direction === 'down' ? 'ダイヤルを隠す' : 'ダイヤルを表示' })
  const box = await handle.boundingBox()
  if (!box) throw new Error('Dial handle is not visible')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const distance = direction === 'down' ? 70 : -70
  const panelTop = () => page.locator(`#${dialId}`).evaluate((dial) => dial.parentElement!.getBoundingClientRect().top)
  const startTop = await panelTop()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (const step of [0.25, 0.5, 0.75, 1]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance * step }] })
    if (step === 0.75) {
      if (direction === 'down') await expect.poll(panelTop).toBeGreaterThan(startTop + 20)
      else await expect.poll(panelTop).toBeLessThan(startTop - 20)
    }
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  if (direction === 'down') await expect(page.locator(`#${dialId}`)).toHaveCSS('height', '0px')
}

test('dial steps, scroll and direct entry save the displayed values', async ({ page }) => {
  const data = await mockApi(page)
  await page.goto('/log')
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await enterWheelValue(page, '重量', '80')
  await enterWheelValue(page, '回数', '5')
  await nudgeWheel(page, '重量', 'up')
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '82.5')
  await nudgeWheel(page, '重量', 'down')
  await nudgeWheel(page, '回数', 'up')
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '6')
  await slideDial(page, 'down')
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveCount(0)
  // Hiding the dials keeps the actions, so a set can still be completed or the exercise changed.
  await expect(page.getByRole('button', { name: 'セット完了', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '種目を変える', exact: true })).toBeVisible()
  await slideDial(page, 'up')
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '80')
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '6')
  const wheel = page.getByLabel('重量をスクロールで選択', { exact: true })
  await wheel.hover()
  await page.mouse.wheel(0, 112)
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '85')
  await nudgeWheel(page, '重量', 'down')
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '82.5')
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByRole('button', { name: 'セット完了', exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/dial-controls-${width}.png` })
  }
  // The exercise's chart is one tap away, and returning keeps the dial values.
  await page.getByRole('link', { name: 'ベンチプレスのグラフ', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'ベンチプレス', exact: true })).toBeVisible()
  // 戻るボタンは置かず、端末の戻る操作で記録画面に戻る
  await page.goBack()
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '82.5')
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '6')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  expect(data.sets[0]).toMatchObject({ weight_kg: 82.5, reps: 6 })
})

test('admin screen ID setting also shows button IDs on recording controls', async ({ page }) => {
  await mockApi(page, false, true)
  await page.getByRole('button', { name: 'プロフィールメニュー' }).click()
  await page.getByRole('switch', { name: /画面IDを表示/ }).click()
  await page.getByRole('button', { name: 'プロフィールメニュー' }).click()
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await expect(page.getByLabel('画面ID REC-02をコピー')).toBeVisible()
  await page.getByText(buttonIdFor('REC-02', 'complete-set')).click()
  await expect(page.getByText(`${buttonIdFor('REC-02', 'complete-set')} をコピーしました`)).toBeVisible()
  await expect(page.getByText(buttonIdFor('REC-02', 'toggle-dial'))).toBeVisible()
  await expect(page.getByText(buttonIdFor('REC-02', 'complete-set'), { exact: true })).toBeVisible()
})

test('continues a finished workout from the exercise card', async ({ page }) => {
  const data = await mockApi(page)
  await page.goto('/log')
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await enterWheelValue(page, '重量', '80')
  await enterWheelValue(page, '回数', '5')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await page.getByRole('link', { name: '今日の記録を編集' }).click()
  await page.getByRole('button', { name: 'ベンチプレスにセットを追加', exact: true }).click()
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'ベンチプレス', exact: true }) }).last()
  const dock = page.getByRole('region', { name: 'セット入力' })
  await expect(dock.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '80')
  await expect(dock.getByText('推定1RM 90', { exact: true })).toBeVisible()
  await expect(dock.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '5')
  await expect(card.getByRole('spinbutton')).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'メイン' })).toHaveCount(0)
  await slideDial(page, 'down', 'history-dials')
  await expect(dock.getByRole('spinbutton', { name: '重量', exact: true })).toHaveCount(0)
  await expect(dock.getByRole('button', { name: 'セットを追加', exact: true })).toBeVisible()
  await slideDial(page, 'up', 'history-dials')
  await expect(dock.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '80')
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await dock.getByRole('spinbutton', { name: '重量', exact: true }).scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/history-dock-add-${width}.png` })
  }
  await nudgeWheel(dock, '重量', 'up')
  await expect(dock.getByText('推定1RM 92.8', { exact: true })).toBeVisible()
  await dock.getByRole('button', { name: 'セットを追加', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(2)
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible()
  const addedRow = page.locator(`#history-set-${data.sets[1].id}`)
  await expect(addedRow).toHaveClass(/outline-accent/)
  await expect(addedRow).toBeInViewport()
  await expect(page.getByText('追加しました', { exact: true })).toHaveCount(0)
  expect(data.sets[1]).toMatchObject({ exercise_id: 'bench', weight_kg: 82.5, reps: 5, set_index: 2, workout_id: data.sets[0].workout_id })
  await page.reload()
  await expect(page.getByRole('button', { name: /ベンチプレス 82.5kg 5回を編集/ })).toBeVisible()
  await page.getByRole('button', { name: '種目を追加', exact: true }).click()
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await expect(page.getByRole('region', { name: 'セット入力' }).getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '82.5')
  await expect(page.getByRole('navigation', { name: 'メイン' })).toHaveCount(0)
})

test('scrolls to a set added to an exercise above the current viewport', async ({ page }) => {
  const data = await mockApi(page)
  const workoutId = 'scroll-workout'
  const createdAt = new Date().toISOString()
  data.workouts.push({ id: workoutId, user_id: USER, performed_at: createdAt, created_at: createdAt })
  for (const [index, exerciseId] of ['bench', 'chin', 'press', 'machine', 'fly', 'squat', 'deadlift', 'legpress'].entries()) {
    data.sets.push({ id: `scroll-set-${index}`, workout_id: workoutId, exercise_id: exerciseId, set_index: 1, weight_kg: 40, reps: 8, created_at: new Date(Date.now() + index * 1000).toISOString() })
  }
  await page.goto(`/history/${workoutId}`)
  await page.getByRole('button', { name: 'ベンチプレスにセットを追加' }).click()
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(page.getByRole('heading', { name: 'ベンチプレス' })).not.toBeInViewport()
  await page.getByRole('region', { name: 'セット入力' }).getByRole('button', { name: 'セットを追加' }).click()
  await expect.poll(() => data.sets.length).toBe(9)
  const addedRow = page.locator(`#history-set-${data.sets[8].id}`)
  await expect(addedRow).toBeInViewport({ ratio: 0.8 })
  await expect(addedRow).toHaveClass(/outline-accent/)
})

test('set columns stay aligned when RM values differ or are unavailable', async ({ page }) => {
  await mockApi(page)
  await page.goto('/log')
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  for (const reps of [10, 9, 14]) {
    await enterWheelValue(page, '重量', '80')
    await enterWheelValue(page, '回数', String(reps))
    await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  }
  const referenceSet = page.getByRole('button', { name: /ベンチプレス 3set .*のメモ/ })
  await expect(referenceSet.getByText('参考値', { exact: true })).toBeVisible()
  await expect(referenceSet.getByText('推定1RM 117.3', { exact: true })).toBeVisible()
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const rows = page.getByRole('button', { name: /ベンチプレス .*set .*のメモ/ })
    await expect(rows).toHaveCount(3)
    const positions = await rows.evaluateAll(elements => elements.map(el => {
      const cells = el.children
      return [cells[1].getBoundingClientRect().left, cells[2].getBoundingClientRect().left]
    }))
    expect(positions[0]).toEqual(positions[1])
    expect(positions[1]).toEqual(positions[2])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/set-columns-${width}.png`, fullPage: true })
  }
})

test('failed screen download keeps navigation available', async ({ page }) => {
  await mockApi(page)
  await page.goto('/log')
  await page.route('**/features/history/HistoryPage.tsx*', route => route.abort())
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: '履歴', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('画面を表示できませんでした')
  await expect(page.getByRole('button', { name: '再読み込み' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'メイン' })).toBeVisible()
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: 'ホーム', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

async function holdDrag(page: Page, source: Locator, target: Locator, cancel = false) {
  await expect(source).toBeEnabled()
  await source.scrollIntoViewIfNeeded()
  const from = (await source.boundingBox())!
  const to = (await target.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const x = from.x + from.width / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from.y + from.height / 2 }] })
  await page.waitForTimeout(400)
  await expect(source).toHaveAttribute('aria-pressed', 'true')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: to.y + to.height / 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

const USER = '11111111-1111-4111-8111-111111111111'
type SetRow = { id: string; workout_id: string; exercise_id: string; weight_kg: number; reps: number; set_index: number; created_at: string; note?: string | null }
type WorkoutRow = { id: string; user_id: string; performed_at: string; created_at: string }
async function mockApi(page: Page, withPreviousWorkout = false, admin = false) {
  const bodyweights: { recorded_on: string; bodyweight_kg: number; body_fat_pct?: number | null }[] = []
  const exercises = [
    { id: 'bench', name: 'ベンチプレス', name_normalized: 'ベンチプレス', muscle_group: 'chest', is_preset: true, created_by: null },
    { id: 'chin', name: 'チンニング', name_normalized: 'チンニング', muscle_group: 'back', is_preset: true, created_by: null, is_bodyweight: true },
    { id: 'press', name: 'ダンベルベンチプレス', name_normalized: 'ダンベルベンチプレス', muscle_group: 'chest', is_preset: true, created_by: null },
    { id: 'machine', name: 'チェストプレス', name_normalized: 'チェストプレス', muscle_group: 'chest', is_preset: true, created_by: null },
    { id: 'fly', name: 'ダンベルフライ', name_normalized: 'ダンベルフライ', muscle_group: 'chest', is_preset: true, created_by: null },
    { id: 'squat', name: 'スクワット', name_normalized: 'スクワット', muscle_group: 'legs', is_preset: true, created_by: null },
    { id: 'deadlift', name: 'デッドリフト', name_normalized: 'デッドリフト', muscle_group: 'back', is_preset: true, created_by: null },
    { id: 'legpress', name: 'レッグプレス', name_normalized: 'レッグプレス', muscle_group: 'legs', is_preset: true, created_by: null },
  ] as Array<{ id: string; name: string; name_normalized: string; muscle_group: string; is_preset: boolean; created_by: string | null }>
  const workouts: WorkoutRow[] = []
  const sets: SetRow[] = []
  if (withPreviousWorkout) {
    workouts.push({ id: 'previous', user_id: USER, performed_at: '2025-09-20T03:00:00Z', created_at: '2025-09-20T03:00:00Z' })
    sets.push(
      { id: 'previous-1', workout_id: 'previous', exercise_id: 'bench', set_index: 1, weight_kg: 60, reps: 10, created_at: '2025-09-20T03:00:00Z' },
      { id: 'previous-2', workout_id: 'previous', exercise_id: 'bench', set_index: 2, weight_kg: 80, reps: 8, note: '最後は補助あり\n次回はフォームを意識して同じ重量で挑戦する', created_at: '2025-09-20T03:01:00Z' },
      { id: 'previous-chin', workout_id: 'previous', exercise_id: 'chin', set_index: 1, weight_kg: -20, reps: 5, created_at: '2025-09-20T03:02:00Z' },
    )
  }
  const goals: Array<{ id: string; user_id: string; label: string; target_date: string; target_total_kg: number; created_at: string }> = []
  const routines: Array<{id: string; user_id: string; name: string; exercise_ids: string[]}> = []
  let preference: { user_id: string; exercise_order: string[] } | null = null
  const session = {
    access_token: 'mock-access-token', refresh_token: 'mock-refresh-token', token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: USER, aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  }
  await page.route('https://example.supabase.co/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const table = url.pathname.split('/').at(-1)
    const method = req.method()
    const body = req.postData() ? req.postDataJSON() : null
    const eq = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, '')
    const respond = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204 })
    if (table === 'token') return respond(session)
    if (table === 'user') return respond(session.user)
    if (table === 'logout') return respond({})
    if (table === 'profiles') return respond({ id: USER, display_name: 'テストユーザー' })
    if (table === 'admins') return respond(admin ? [{ user_id: USER }] : [])
    if (table === 'admin_unread_feedback_count') return respond(0)
    if (table === 'my_big3_data') return respond({
      exercises: exercises.filter(e => e.is_preset && ['スクワット', 'ベンチプレス', 'デッドリフト'].includes(e.name_normalized)),
      mappings: [],
      sets: sets.filter(s => workouts.some(w => w.id === s.workout_id && w.user_id === USER)).map(s => ({
        exercise_id: s.exercise_id, weight_kg: s.weight_kg, reps: s.reps,
        performed_at: workouts.find(w => w.id === s.workout_id)!.performed_at,
      })),
    })
    if (table === 'bodyweight_logs') {
      if (method === 'POST') { bodyweights.splice(0, bodyweights.length, ...bodyweights.filter((b) => b.recorded_on !== body.recorded_on), body); return respond(null, 201) }
      if (method === 'DELETE') { const i = bodyweights.findIndex((b) => b.recorded_on === eq('recorded_on')); if (i >= 0) bodyweights.splice(i, 1); return respond(null) }
      return respond(bodyweights)
    }
    if (table === 'strength_goals') {
      if (method === 'POST') {
        const existing = goals.find((g) => g.id === body.id)
        if (existing) Object.assign(existing, body)
        else goals.push({ ...body, created_at: new Date().toISOString() })
        return respond(goals.find((g) => g.id === body.id))
      }
      return respond(goals)
    }
    if (table === 'exercise_preferences') {
      if (method === 'POST') preference = body
      return respond(preference)
    }
    if (table === 'training_routines') {
      if (method === 'POST') {
        const index = routines.findIndex((r) => r.id === body.id)
        if (index >= 0) routines[index] = body
        else routines.push(body)
        return respond(body)
      }
      if (method === 'DELETE') {
        const index = routines.findIndex((r) => r.id === eq('id'))
        if (index >= 0) routines.splice(index, 1)
        return respond(null)
      }
      return respond(routines)
    }
    if (table === 'exercises') {
      if (method === 'POST') {
        const next = { ...body, id: 'custom-' + exercises.length }
        exercises.push(next)
        return respond(next, 201)
      }
      const match = exercises.filter(e => !eq('id') || e.id === eq('id'))
      return respond(req.headers().accept?.includes('object') ? match[0] ?? null : match)
    }
    if (table === 'workouts') {
      if (method === 'POST') {
        const next = { ...body, id: body.id ?? 'workout-' + (workouts.length + 1), performed_at: body.performed_at ?? new Date().toISOString(), created_at: new Date().toISOString() }
        workouts.push(next)
        return respond(req.headers().accept?.includes('object') ? next : [next], 201)
      }
      const match = workouts.filter((w) => (!eq('id') || w.id === eq('id')) && (!eq('user_id') || w.user_id === eq('user_id')))
      if (method === 'PATCH') {
        match.forEach((w) => Object.assign(w, body))
        return respond(match[0])
      }
      if (method === 'DELETE') {
        const ids = match.map((w) => w.id)
        for (let i = workouts.length - 1; i >= 0; i--) if (ids.includes(workouts[i].id)) workouts.splice(i, 1)
        for (let i = sets.length - 1; i >= 0; i--) if (ids.includes(sets[i].workout_id)) sets.splice(i, 1)
        return respond(null)
      }
      const filters = url.searchParams.getAll('performed_at')
      const exerciseId = eq('workout_sets.exercise_id')
      const matchingDays = match.filter((w) => (!exerciseId || sets.some(s => s.workout_id === w.id && s.exercise_id === exerciseId)) && filters.every((filter) =>
        filter.startsWith('gte.') ? w.performed_at >= filter.slice(4) :
        filter.startsWith('lt.') ? w.performed_at < filter.slice(3) : true))
      if (url.searchParams.get('order')?.startsWith('performed_at.desc')) matchingDays.sort((a, b) => b.performed_at.localeCompare(a.performed_at))
      const result = matchingDays.slice(0, Number(url.searchParams.get('limit') ?? matchingDays.length)).map((w) => ({
        ...w, profiles: { display_name: 'テストユーザー' },
        workout_sets: sets.filter((s) => s.workout_id === w.id && (!exerciseId || s.exercise_id === exerciseId)).map((s) => ({ ...s, exercises: { name: exercises.find((e) => e.id === s.exercise_id)?.name } })),
      }))
      return respond(req.headers().accept?.includes('object') ? result[0] ?? null : result)
    }
    if (table === 'workout_sets') {
      const match = sets.filter((s) => (!eq('id') || s.id === eq('id')) && (!eq('workout_id') || s.workout_id === eq('workout_id')) && (!eq('exercise_id') || s.exercise_id === eq('exercise_id')))
      if (method === 'POST') {
        const existing = sets.find((s) => s.id === body.id)
        if (existing) Object.assign(existing, body)
        else sets.push({ ...body, created_at: new Date().toISOString() })
        return respond(req.headers().accept?.includes('object') ? { id: body.id } : null, 201)
      }
      if (method === 'PATCH') { match.forEach((s) => Object.assign(s, body)); return respond(match[0]) }
      if (method === 'DELETE') {
        const ids = match.map((s) => s.id)
        for (let i = sets.length - 1; i >= 0; i--) if (ids.includes(sets[i].id)) sets.splice(i, 1)
        return respond(null)
      }
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { 'content-range': '0-0/' + match.length }, body: '' })
      return respond([...match].reverse().map((s) => ({ ...s, workouts: { performed_at: workouts.find((w) => w.id === s.workout_id)?.performed_at ?? new Date().toISOString() } })))
    }
    return respond([])
  })
  await page.goto('/login')
  await page.getByLabel('メールアドレス').fill('test@example.com')
  await page.getByLabel('パスワード').fill('mock-password')
  await page.getByRole('button', { name: 'ログイン', exact: true }).click()
  // The app opens on the home dashboard; the start button leads to recording.
  await expect(page.getByRole('region', { name: '今月のトレーニング' })).toBeVisible()
  await page.getByRole('link', { name: /記録する/ }).click()
  await expect(page.getByRole('heading', { name: '今日のトレーニング' })).toBeVisible()
  return { sets, workouts, exercises, routines, goals, bodyweights }
}

test('recording references the previous day and memos without changing input or current sets', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  const data = await mockApi(page, true)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  const previous = page.locator('details[aria-label="前回の記録"]')
  await expect(previous).toContainText('2025/9/20 · 2セット')
  await expect(previous).not.toHaveAttribute('open')
  const weight = page.getByRole('spinbutton', { name: '重量' })
  const reps = page.getByRole('spinbutton', { name: '回数' })
  await expect(weight).toHaveAttribute('aria-valuenow', '80')
  await expect(reps).toHaveAttribute('aria-valuenow', '8')
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await previous.locator('summary').click()
    await expect(previous.getByText(/最後は補助あり/)).toBeVisible()
    await expect(previous.getByRole('listitem')).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const summaryBox = (await previous.locator('summary').boundingBox())!
    expect(summaryBox.height).toBeGreaterThanOrEqual(56)
    await page.screenshot({ path: `test-results/previous-workout-expanded-${width}.png`, animations: 'disabled' })
    await previous.locator('summary').click()
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: 'test-results/previous-workout-compact-390.png', animations: 'disabled' })
  await expect(weight).toHaveAttribute('aria-valuenow', '80')
  await expect(reps).toHaveAttribute('aria-valuenow', '8')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(4)
  const today = page.getByRole('region', { name: '記録済みセット' })
  await expect(today.getByRole('listitem')).toHaveCount(1)
  await expect(today).not.toContainText('最後は補助あり')
  await previous.locator('summary').click()
  await expect(previous.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: '種目を変える', exact: true }).click()
  await page.getByRole('button', { name: '背中', exact: true }).click()
  await page.getByRole('button', { name: 'チンニング', exact: true }).click()
  await expect(previous).not.toHaveAttribute('open')
  await expect(previous).toContainText('−20 kg × 5回')
  await expect(previous).not.toContainText('最後は補助あり')
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toBeVisible()
  expect(errors).toEqual([])
})

test('mobile: floating record actions stay above navigation and open the correct entry', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  const data = await mockApi(page)
  const checkPlacement = async (action: Locator) => {
    await expect(action).toBeVisible()
    const box = (await action.boundingBox())!
    const nav = (await page.getByRole('navigation', { name: 'メイン' }).boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(56)
    expect(box.y + box.height).toBeLessThanOrEqual(nav.y - 12)
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 12)
    expect(await action.evaluate((element) => {
      const b = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
    })).toBe(true)
    return box
  }
  await page.getByRole('link', { name: 'ホーム', exact: true }).click()
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await checkPlacement(page.getByRole('link', { name: '記録する', exact: true }))
  }
  await page.screenshot({ path: 'test-results/floating-record-home.png', fullPage: true })
  await page.getByRole('link', { name: '記録する', exact: true }).click()
  await expect(page).toHaveURL(/\/log$/)
  await expect(page.getByRole('heading', { name: '今日のトレーニング' })).toBeVisible()
  await page.getByRole('link', { name: '履歴', exact: true }).click()
  await expect(page.getByRole('link', { name: 'この日に記録', exact: true })).toHaveCount(0)
  await page.goto('/history?date=2020-02-03')
  const historyAction = page.getByRole('link', { name: 'この日に記録', exact: true })
  await checkPlacement(historyAction)
  await expect(historyAction).toHaveAttribute('href', '/history/new?date=2020-02-03')
  await page.screenshot({ path: 'test-results/floating-record-history.png', fullPage: true })
  await historyAction.click()
  await expect(page).toHaveURL(/\/history\/new\?date=2020-02-03$/)
  await expect(page.getByLabel('トレーニング日')).toHaveCount(0)

  data.bodyweights.push({ recorded_on: '2020-02-03', bodyweight_kg: 70, body_fat_pct: 16 })
  await page.getByRole('link', { name: '体組成', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 640 })
  const bodyAction = page.getByRole('button', { name: '体重を記録', exact: true })
  await expect(bodyAction).toBeEnabled()
  const before = await checkPlacement(bodyAction)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const after = await checkPlacement(bodyAction)
  expect(after.y).toBe(before.y)
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: 'test-results/floating-record-body.png', fullPage: true })
  await bodyAction.click()
  const sheet = page.getByRole('dialog', { name: /^\d{4}\/\d{2}\/\d{2}/ })
  await expect(sheet).toBeVisible()
  expect(await sheet.evaluate((element) => element.matches(':modal'))).toBe(true)
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')
  await expect(page.getByLabel('体重（kg）')).toBeFocused()
  await expect(bodyAction).toHaveCount(0)
  expect(data.bodyweights).toHaveLength(1)
  await page.getByLabel('体脂肪率（%）').focus()
  await expect(bodyAction).toHaveCount(0)
  for (let index = 0; index < 5; index++) {
    await page.keyboard.press('Tab')
    // Native dialogs may move focus to browser chrome between cycles, but
    // never to an interactive element on the underlying page.
    expect(await sheet.evaluate((element) => document.activeElement === document.body || element.contains(document.activeElement))).toBe(true)
  }
  await page.getByLabel('体重（kg）').fill('75')
  await page.getByRole('button', { name: '入力を閉じる' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(bodyAction).toBeFocused()
  expect(data.bodyweights).toHaveLength(1)
  expect(data.bodyweights[0].bodyweight_kg).toBe(70)
  await bodyAction.click()
  await expect(page.getByLabel('体重（kg）')).toHaveValue('70')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await bodyAction.click()
  await page.mouse.click(8, 8)
  await expect(sheet).toHaveCount(0)
  await bodyAction.click()
  await page.screenshot({ path: 'test-results/body-entry-sheet-mobile.png', animations: 'disabled' })
  // Model iOS's keyboard shrinking visualViewport while innerHeight stays fixed.
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 360 })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await expect.poll(async () => ((await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height)).toBeLessThanOrEqual(360)
  const save = page.getByRole('button', { name: '記録する', exact: true })
  const saveBox = (await save.boundingBox())!
  expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(360)
  await page.getByLabel('体重（kg）').fill('5')
  await save.click()
  await expect(sheet.getByRole('alert')).toContainText('体重は20〜300kg')
  await expect(page.getByLabel('体重（kg）')).toHaveValue('5')
  expect(data.bodyweights).toHaveLength(1)
  await page.evaluate(() => {
    Reflect.deleteProperty(window.visualViewport!, 'height')
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await page.getByRole('button', { name: '入力を閉じる' }).click()
  await checkPlacement(bodyAction)
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  expect(errors).toEqual([])
})

test('mobile: recorded sets stay above the bottom input dock and exact dial values survive', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  const dock = page.getByRole('region', { name: 'セット入力', exact: true }).locator('> div')
  const recorded = page.getByRole('region', { name: '記録済みセット', exact: true })
  await expect(dock.locator('input')).toHaveCount(0)
  await enterWheelValue(page, '重量', '82.3')
  await enterWheelValue(page, '回数', '8')
  await expect(page.getByRole('button', { name: '重量を直接入力', exact: true })).toContainText('82.3')
  // Scrolling from an exact custom value must not shift the highlighted row.
  const weightWheel = page.getByLabel('重量をスクロールで選択', { exact: true })
  await weightWheel.hover()
  await page.mouse.wheel(0, 112)
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '85')
  await expect(page.getByRole('button', { name: '重量を直接入力', exact: true })).toContainText('85')
  await enterWheelValue(page, '重量', '82.3')
  await enterWheelValue(page, '回数', '8')
  const complete = page.getByRole('button', { name: /^(セット完了|✓ 記録しました)$/ })
  for (let index = 0; index < 8; index++) {
    await complete.click()
    await expect.poll(() => data.sets.length).toBe(index + 1)
  }
  expect(data.sets[0]).toMatchObject({ weight_kg: 82.3, reps: 8 })
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(page.getByRole('navigation', { name: 'メイン' })).toHaveCount(0)
    const dockBox = (await dock.boundingBox())!
    const lastBox = (await recorded.getByRole('listitem').last().boundingBox())!
    const buttonBox = (await complete.boundingBox())!
    await expect.poll(async () => {
      const selected = (await page.getByRole('button', { name: '重量を直接入力', exact: true }).boundingBox())!
      const wheel = (await weightWheel.boundingBox())!
      return Math.abs(selected.y + selected.height / 2 - wheel.y - wheel.height / 2)
    }).toBeLessThan(1)
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(dockBox.y)
    expect(Math.abs(dockBox.y + dockBox.height - viewport.height)).toBeLessThan(2)
    expect(buttonBox.y + buttonBox.height).toBeLessThan(viewport.height)
    expect(buttonBox.height).toBeGreaterThanOrEqual(56)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/log-bottom-dock-${viewport.width}.png`, animations: 'disabled' })
  }
  await page.getByRole('button', { name: '重量を直接入力', exact: true }).click()
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 360 })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await expect.poll(async () => { const box = (await complete.boundingBox())!; return box.y + box.height }).toBeLessThanOrEqual(360)
  await page.getByRole('spinbutton', { name: '重量', exact: true }).fill('85.1')
  await page.getByRole('spinbutton', { name: '重量', exact: true }).press('Tab')
  await page.evaluate(() => {
    Reflect.deleteProperty(window.visualViewport!, 'height')
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await complete.click()
  await expect.poll(() => data.sets.at(-1)?.weight_kg).toBe(85.1)
  expect(errors).toEqual([])
})

test('mobile: active exercise stays first and scrolling cannot drop the dock behind navigation', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  const complete = page.getByRole('button', { name: /^(セット完了|✓ 記録しました)$/ })
  for (let index = 0; index < 8; index++) {
    await complete.click()
    await expect.poll(() => data.sets.length).toBe(index + 1)
  }
  await page.getByRole('button', { name: '種目を変える', exact: true }).click()
  await page.getByRole('button', { name: 'ダンベルプレス', exact: true }).click()
  const recorded = page.getByRole('region', { name: '記録済みセット' })
  await expect(recorded.getByRole('heading').first()).toHaveText('ダンベルプレス')
  await expect(recorded.getByText('最初のセットを記録しましょう')).toBeVisible()
  await complete.click()
  await expect.poll(() => data.sets.length).toBe(9)
  // Returning to an earlier exercise pins it, rather than just reversing the list.
  await page.getByRole('button', { name: '種目を変える', exact: true }).click()
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await expect(recorded.getByRole('heading').first()).toHaveText('ベンチプレス')
  const dock = page.getByRole('region', { name: 'セット入力' }).locator('> div')
  const finish = page.getByRole('button', { name: '記録を終了', exact: true })
  for (const size of [{ width: 390, height: 844 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(size)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(finish).toBeInViewport()
    await expect(page.getByRole('link', { name: 'ベンチプレスのグラフ', exact: true })).toBeInViewport()
    expect((await finish.boundingBox())!.height).toBeGreaterThanOrEqual(56)
    // Safari chrome changes visualViewport during scrolling, without a keyboard.
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => innerHeight - 44 })
      window.visualViewport!.dispatchEvent(new Event('scroll'))
    })
    // Recording hides the navigation; the dock rests on the screen's bottom edge.
    await expect(page.getByRole('navigation', { name: 'メイン' })).toHaveCount(0)
    const panel = (await dock.boundingBox())!
    expect(Math.abs(panel.y + panel.height - size.height)).toBeLessThan(2)
    expect((await complete.boundingBox())!.y + (await complete.boundingBox())!.height).toBeLessThan(size.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/log-active-exercise-${size.width}.png` })
    await page.evaluate(() => Reflect.deleteProperty(window.visualViewport!, 'height'))
  }
  await page.getByRole('button', { name: '重量を直接入力', exact: true }).click()
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 360 })
    Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, get: () => 48 })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await expect.poll(async () => { const box = (await complete.boundingBox())!; return box.y + box.height }).toBeLessThanOrEqual(408)
  await page.evaluate(() => {
    Reflect.deleteProperty(window.visualViewport!, 'height')
    Reflect.deleteProperty(window.visualViewport!, 'offsetTop')
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await page.getByRole('spinbutton', { name: '重量', exact: true }).press('Tab')
  await finish.click()
  await expect(page).toHaveURL(/\/$/)
  expect(data.sets).toHaveLength(9)
  expect(errors).toEqual([])
})

test('mobile: direct logging, body groups, past dates, editing and deletion', async ({ page }) => {
  const data = await mockApi(page)
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '設定', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'メンバー', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'トレーニング開始', exact: true })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/home-mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await enterWheelValue(page, '重量', '62.5')
  await enterWheelValue(page, '回数', '8')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  expect(data.sets[0].weight_kg).toBe(62.5)
  expect(data.sets[0].reps).toBe(8)
  await page.screenshot({ path: 'test-results/log-mobile.png', fullPage: true })
  await expect(page.getByRole('button', { name: /ベンチプレス 1set .*のメモ/ }).getByText('推定1RM 77.6', { exact: true })).toBeVisible()
  await enterWheelValue(page, '重量', '80')
  await enterWheelValue(page, '回数', '6')
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ', exact: true }).click()
  await page.getByRole('link', { name: /続きを記録|記録する/ }).click()
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '80')
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '6')
  const wheel=page.getByLabel('重量をスクロールで選択',{exact:true})
  await wheel.hover()
  await page.mouse.wheel(0,112)
  await expect(page.getByRole('spinbutton',{name:'重量',exact:true})).toHaveAttribute('aria-valuenow', '85')
  await page.screenshot({path:'test-results/log-mobile-redesigned.png',fullPage:true})
  await page.getByRole('button', { name: 'プロフィールメニュー', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ログアウト', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ログアウト', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /続きを記録.*今日 1セット/ })).toBeVisible()
  await page.getByRole('link', { name: /続きを記録/ }).click()
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  // Finishing returns home, which lists today's workout.
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toContainText('ベンチプレス')
  await page.getByRole('region', { name: '今日のトレーニング' }).getByRole('link', { name: 'ベンチプレス', exact: true }).click()
  await expect(page).toHaveURL(/\/exercises\/bench$/)
  await expect(page.getByRole('heading', { name: 'ベンチプレス', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '推定1RMの推移（日ごとの最高）' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toBeVisible()
  await page.screenshot({ path: 'test-results/home-exercise-links-mobile.png', fullPage: true })
  await page.getByRole('link', { name: '今日の記録を編集' }).click()
  await expect(page.getByRole('heading', { name: /年\d+月\d+日/ })).toBeVisible()
  await page.getByRole('button', { name: '完了', exact: true }).click()
  await page.getByRole('link', { name: '履歴', exact: true }).click()
  await expect(page.getByRole('link', { name: /日付を選んで追加/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '編集', exact: true })).toHaveCount(0)
  await expect(page.getByText('今月の記録')).toHaveCount(0)
  await page.getByRole('button', { name: /トレーニングあり/ }).click()
  await page.getByRole('link', { name: 'ベンチプレス', exact: true }).click()
  await expect(page.getByRole('heading', { name: '推定1RMの推移（日ごとの最高）' })).toBeVisible()
  await page.goBack()
  await page.getByRole('link', { name: '編集', exact: true }).click()
  await page.getByRole('button', { name: /62.5kg 8回を編集/ }).click()
  await enterWheelValue(page, '重量', '65')
  await page.getByRole('button', { name: '変更を保存' }).click()
  await expect(page.getByRole('button', { name: /65kg 8回を編集/ })).toBeVisible()
  await page.getByRole('button', { name: '完了', exact: true }).click()
  await page.goto('/history?date=2020-02-01')
  await page.getByRole('button', { name: '2月3日', exact: true }).click()
  await page.getByRole('link', { name: 'この日に記録', exact: true }).click()
  await expect(page).toHaveURL(/\/history\/new\?date=2020-02-03$/)
  await page.getByRole('button', { name: '脚', exact: true }).click()
  await page.getByRole('button', { name: 'スクワット', exact: true }).click()
  await enterWheelValue(page, '重量', '100')
  // Creating a past workout navigates and refetches it; the optimistic row
  // alone does not mean that the saved-date reset has finished.
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url())
      return response.request().method() === 'GET' && url.pathname.endsWith('/workouts')
        && url.searchParams.get('id') === `eq.${data.workouts[1]?.id}`
    }),
    page.getByRole('button', { name: 'セットを追加', exact: true }).click(),
  ])
  await expect(page.getByRole('heading', { name: '2020年2月3日' })).toBeVisible()
  await expect(page.getByRole('button', { name: /100kg 10回を編集/ })).toBeVisible()
  expect(new Date(data.workouts[1].performed_at).getFullYear()).toBe(2020)
  await expect(page.getByLabel('トレーニング日')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '日付の変更を保存' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/history-editor-mobile.png', fullPage: true })
  await page.reload()
  await expect(page.getByRole('heading', { name: '2020年2月3日' })).toBeVisible()
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const box = (await page.getByRole('heading', { name: '2020年2月3日' }).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/history-date-${width}.png` })
  }
  await page.getByRole('button', { name: '完了', exact: true }).click()
  await expect(page.getByRole('heading', { name: '2020年2月' })).toBeVisible()
  await expect(page.getByRole('link', { name: '編集', exact: true })).toHaveCount(1)
  await page.getByRole('button', { name: '2月5日', exact: true }).click()
  await expect(page.getByText('この日の記録はありません')).toBeVisible()
  await page.getByRole('link', { name: 'この日に記録', exact: true }).click()
  await expect(page).toHaveURL(/\/history\/new\?date=2020-02-05$/)
  await page.getByRole('button', { name: '完了', exact: true }).click()
  await page.getByRole('button', { name: '2月3日 トレーニングあり', exact: true }).click()
  await page.getByRole('link', { name: '編集', exact: true }).last().click()
  await expect(page.getByRole('heading', { name: '2020年2月3日' })).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  // Sets are deleted by swiping the row left, as on the recording screen.
  const row = (await page.getByRole('button', { name: /100kg 10回を編集/ }).boundingBox())!
  await page.mouse.move(row.x + row.width - 10, row.y + row.height / 2)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(row.x + row.width - 10 - 30 * step, row.y + row.height / 2)
  await page.mouse.up()
  await expect(page.getByRole('button', { name: /100kg 10回を編集/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'この記録を削除', exact: true }).click()
  await expect(page).toHaveURL(/\/history\?date=2020-02-03$/)
  expect(data.workouts).toHaveLength(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('personal exercise creation stays in the chosen body group', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: '肩', exact: true }).click()
  await page.getByRole('button', { name: /肩の種目を追加/ }).click()
  await page.getByRole('button', { name: /リストにない種目を入力/ }).click()
  await page.getByRole('textbox', { name: '種目名' }).fill('ケーブルサイドレイズ')
  await page.getByRole('button', { name: '追加して記録' }).click()
  await expect(page.getByRole('link', { name: 'ケーブルサイドレイズのグラフ', exact: true })).toBeVisible()
  expect(data.exercises.at(-1)).toMatchObject({ muscle_group: 'shoulders', created_by: USER, is_preset: false })
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await page.getByRole('link', { name: /続きを記録|記録する/ }).click()
  await page.getByRole('button', { name: '肩', exact: true }).click()
  await expect(page.getByRole('region', { name: '肩の種目' }).getByRole('button', { name: 'ケーブルサイドレイズ 自分の種目', exact: true })).toBeVisible()
})

test('routines and catalog order persist; history switches edit targets without cancel', async ({ page }) => {
  test.setTimeout(90_000)
  const data = await mockApi(page)
  await expect(page.getByText('最近使った種目')).toHaveCount(0)
  await holdDrag(page, page.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true }), page.getByRole('button', { name: 'ベンチプレスを長押しして並び替え', exact: true }), true)
  await expect(page.getByRole('region', { name: '胸の種目', exact: true }).getByRole('button').first()).toHaveText('ベンチプレス')
  await holdDrag(page, page.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true }), page.getByRole('button', { name: 'ベンチプレスを長押しして並び替え', exact: true }))
  await expect(page.getByRole('region', { name: '胸の種目', exact: true }).getByRole('button').first()).toHaveText('チェストプレス')
  await expect(page.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true })).toBeEnabled()
  await page.reload()
  await expect(page.getByRole('region', { name: '胸の種目', exact: true }).getByRole('button').first()).toHaveText('チェストプレス')
  await page.getByRole('button', { name: '＋ 作る', exact: true }).click()
  await page.getByLabel('ルーティン名').fill('胸の日')
  await page.getByRole('button', { name: '＋ ルーティンに種目を追加', exact: true }).click()
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await page.getByRole('button', { name: '＋ ルーティンに種目を追加', exact: true }).click()
  await page.getByRole('button', { name: 'チェストプレス', exact: true }).click()
  await holdDrag(page, page.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true }), page.getByRole('button', { name: 'ベンチプレスを長押しして並び替え', exact: true }))
  await page.getByRole('button', { name: 'ルーティンを保存', exact: true }).click()
  await expect(page.getByRole('button', { name: '胸の日を開始', exact: true })).toBeVisible()
  expect(data.routines[0].exercise_ids).toEqual(['machine', 'bench'])
  await page.reload()
  await page.getByRole('button', { name: '胸の日を編集', exact: true }).click()
  const routineEditor = page.getByRole('region', { name: 'ルーティン編集', exact: true })
  await expect(page.getByRole('region', { name: '胸の種目', exact: true })).toHaveCount(0)
  await routineEditor.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true }).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => data.routines[0].exercise_ids).toEqual(['bench', 'machine'])
  await holdDrag(page, routineEditor.getByRole('button', { name: 'チェストプレスを長押しして並び替え', exact: true }), routineEditor.getByRole('button', { name: 'ベンチプレスを長押しして並び替え', exact: true }))
  await expect.poll(() => data.routines[0].exercise_ids).toEqual(['machine', 'bench'])
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: '胸の日を開始', exact: true }).click()
  await enterWheelValue(page, '重量', '40')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  await page.getByRole('button', { name: /次の種目/ }).click()
  await page.reload()
  await expect(page.getByRole('region', { name: '進行中のルーティン' })).toContainText('2 / 2種目')
  await enterWheelValue(page, '重量', '60')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(2)
  expect(data.sets.map((s) => s.exercise_id)).toEqual(['machine', 'bench'])
  await page.screenshot({ path: 'test-results/routine-mobile.png', fullPage: true })
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await page.getByRole('button', { name: /トレーニングあり/ }).click()
  await page.getByRole('link', { name: '編集', exact: true }).click()
  await page.getByRole('button', { name: /チェストプレス 40kg.*を編集/ }).click()
  await enterWheelValue(page, '重量', '45')
  await page.getByRole('button', { name: /ベンチプレス 60kg.*を編集/ }).click()
  await enterWheelValue(page, '回数', '12')
  await page.getByRole('button', { name: /チェストプレス 40kg.*を編集/ }).click()
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '45')
  await page.getByRole('button', { name: '変更を保存', exact: true }).click()
  await page.getByRole('button', { name: /ベンチプレス 60kg.*を編集/ }).click()
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '12')
  await page.getByRole('button', { name: '変更を保存', exact: true }).click()
  await expect.poll(() => data.sets[1].reps).toBe(12)
  await page.screenshot({ path: 'test-results/history-switch-mobile.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('Big3 score has one editable goal and the logo returns home', async ({ page }) => {
  const data = await mockApi(page)
  const now = new Date().toISOString()
  data.workouts.push({ id: 'w-score', user_id: USER, performed_at: now, created_at: now })
  for (const [exercise_id, weight_kg] of [['squat', 160], ['bench', 80], ['deadlift', 180]] as const) {
    data.sets.push({ id: 's-' + exercise_id, exercise_id, weight_kg, reps: 5, set_index: 1, workout_id: 'w-score', created_at: now })
  }
  await page.getByRole('link', { name: 'BIG3', exact: true }).click()
  const score = page.getByRole('region', { name: 'Big3スコア' })
  await expect(score.getByText('472.5', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '目標を設定', exact: true }).click()
  await page.getByLabel('目標期限', { exact: true }).fill('2027-12-31')
  await page.getByLabel('スクワット', { exact: true }).fill('200')
  await page.getByLabel('ベンチ', { exact: true }).fill('150')
  await page.getByLabel('デッド', { exact: true }).fill('250')
  await expect(page.getByLabel('目標の合計', { exact: true })).toContainText('600')
  await page.getByRole('button', { name: '目標を保存', exact: true }).click()
  await expect(score).toContainText('127.5 kg')
  await expect(score).toContainText('78%')
  await page.getByRole('button', { name: '目標を変更', exact: true }).click()
  await page.getByLabel('スクワット', { exact: true }).fill('170')
  await page.getByLabel('ベンチ', { exact: true }).fill('100')
  await expect(page.getByLabel('目標の合計', { exact: true })).toContainText('520')
  await page.screenshot({ path: 'test-results/strength-goal-form.png' })
  await page.getByRole('button', { name: '目標を保存', exact: true }).click()
  await expect(score).toContainText('目標 520 kg')
  expect(data.goals).toHaveLength(1)
  expect(data.goals[0]).toMatchObject({ target_total_kg: 520, target_squat_kg: 170, target_bench_kg: 100, target_deadlift_kg: 250,
    // The deadline and the deadlift target did not change, so the deadlift keeps its first start.
    start_total_kg: 472.5, start_deadlift_kg: 202.5 })
  await page.reload()
  await expect(score).toContainText('目標 520 kg')
  await expect(score).toContainText('47.5 kg')
  await expect(page.getByText('目標を追加', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/strength-score-mobile.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  // The squat bar on home now shows progress toward its own goal.
  await expect(page.getByRole('link', { name: 'BIG3の詳細へ' })).not.toContainText('目標')
  await page.getByRole('link', { name: 'BIG3の詳細へ' }).screenshot({ path: 'test-results/home-big3-lift-goal.png' })
  // Home is BIG3. Today's sets were seeded above, so recording continues today's single workout.
  await page.getByRole('link', { name: /続きを記録.*今日 3セット/ }).click()
  await expect(page.getByRole('heading', { name: '次はどの種目？' })).toBeVisible()
})

test('sets are deleted by swiping left like a mail app', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  for (const reps of ['8', '6', '4']) {
    await enterWheelValue(page, '回数', reps)
    await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  }
  await expect.poll(() => data.sets.length).toBe(3)
  await expect(page.getByRole('button', { name: '直前のセットを取り消す' })).toHaveCount(0)
  const rows = page.getByRole('listitem')
  const swipe = async (index: number, distance: number) => {
    // 下部の固定タブに隠れているとマウス操作が届かないので、先に一番下までスクロールする
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const box = (await rows.nth(index).boundingBox())!
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width - 10, y)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + box.width - 10 - distance * step / 10, y)
    await page.mouse.up()
  }
  // A long swipe deletes the middle set right away.
  const middle = data.sets[1].id
  await swipe(1, 300)
  await expect.poll(() => data.sets.map((s) => s.id)).not.toContain(middle)
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toContainText('2set')
  // A short swipe only reveals the delete button.
  await swipe(0, 100)
  await expect(page.getByText('削除', { exact: true }).first()).toBeInViewport()
  expect(data.sets).toHaveLength(2)
  await page.screenshot({ path: 'test-results/swipe-delete-mobile.png' })
  await page.getByRole('button', { name: /1set .*を削除$/ }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('sets recorded without signal wait on the phone as 未送信 and are sent once the connection returns', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  // The phone reports it is offline. (context.setOffline would also cut the Vite dev server and reload the page.)
  const setOnline = (online: boolean) => page.evaluate((value) => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  }, online)
  await setOnline(false)
  await expect(page.getByRole('alert')).toContainText('つながったら自動で送ります')
  await enterWheelValue(page, '回数', '6')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect(page.getByRole('button', { name: '未送信・今すぐ送る' })).toHaveCount(1)
  // The phone thinks it is online, but a weak signal drops the request.
  const dropped = (route: import('@playwright/test').Route) => route.abort('internetdisconnected')
  await page.route('**/rest/v1/workout_sets*', dropped)
  await setOnline(true)
  await enterWheelValue(page, '回数', '4')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect(page.getByRole('button', { name: '未送信・今すぐ送る' })).toHaveCount(2)
  await expect(page.getByRole('button', { name: '未保存・再試行', exact: true })).toHaveCount(0)
  expect(data.sets).toHaveLength(1)
  await page.screenshot({ path: 'test-results/offline-queued-sets.png' })
  // Once the signal is back, sending one set sends the rest in order, into the same workout.
  await page.unroute('**/rest/v1/workout_sets*', dropped)
  await page.getByRole('button', { name: '未送信・今すぐ送る' }).first().click()
  await expect.poll(() => data.sets.length).toBe(3)
  expect(data.sets.map((s) => [s.set_index, s.reps]).slice(1)).toEqual([[2, 6], [3, 4]])
  expect(new Set(data.sets.map((s) => s.workout_id)).size).toBe(1)
  await expect(page.getByRole('button', { name: '未送信・今すぐ送る' })).toHaveCount(0)
})

test('reopening the app shows home and the exercise list from last time while the server is slow to answer', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toContainText('ベンチプレス')
  // From now on the database never answers (auth still works, so the session is kept).
  await page.route('**/rest/v1/**', () => {})
  await page.reload()
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toContainText('ベンチプレス')
  await expect(page.getByRole('region', { name: '今月のトレーニング' }).getByRole('button', { name: /トレーニングあり/ })).toHaveCount(1)
  await page.getByRole('link', { name: /記録する|続きを記録/ }).click()
  await expect(page.getByRole('button', { name: 'ベンチプレス', exact: true })).toBeVisible()
})

test('reopening the app mid-workout goes straight to recording; otherwise it opens on the home dashboard', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  // A server-side mock mutation can precede the client's saved acknowledgement.
  // Await the enabled memo action and absence of retry before reloading the draft.
  await expect(page.getByRole('button', { name: /1set .*のメモを追加/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: '未保存・再試行', exact: true })).toHaveCount(0)
  await page.goto('/')
  await expect(page).toHaveURL(/\/log$/)
  await expect(page.getByRole('button', { name: 'セット完了', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('region', { name: '今月のトレーニング' }).getByRole('button', { name: /トレーニングあり/ })).toHaveCount(1)
  await expect(page.getByRole('region', { name: '今日のトレーニング' })).toContainText('ベンチプレス')
  await page.getByRole('link', { name: /続きを記録/ }).click()
  await page.getByRole('button', { name: '記録を終了', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('region', { name: '今月のトレーニング' })).toBeVisible()
  await page.screenshot({ path: 'test-results/home-dashboard-mobile.png', fullPage: true })
  // BIG3 lives on its own tab and no longer carries a record button.
  await page.getByRole('link', { name: 'BIG3', exact: true }).click()
  await expect(page).toHaveURL(/\/big3$/)
  await expect(page.getByRole('region', { name: 'Big3スコア' })).toBeVisible()
  await expect(page.getByRole('link', { name: /記録する|続きを記録/ })).toHaveCount(0)
  // The editor groups the day's sets under each exercise.
  await page.goto('/history/' + data.workouts[0].id)
  await expect(page.getByRole('heading', { name: 'ベンチプレス', exact: true })).toHaveCount(1)
})

test('chin-ups ask for bodyweight once and record assisted sets against the total load', async ({ page }) => {
  const data = await mockApi(page)
  await page.getByRole('button', { name: '背中', exact: true }).click().catch(() => {})
  await page.getByRole('button', { name: 'チンニング', exact: true }).click()
  await page.getByLabel('体重（kg）').fill('70')
  await page.getByRole('button', { name: '体重を保存', exact: true }).click()
  await expect.poll(() => data.bodyweights.length).toBe(1)
  await enterWheelValue(page, '加重', '-20')
  await expect(page.getByText(/総重量/)).toContainText('総重量 50 kg')
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets[0]?.weight_kg).toBe(-20)
  await expect(page.getByRole('listitem').first()).toContainText('−20 kg')
  await page.screenshot({ path: 'test-results/chinning-mobile.png' })
})

test('history calendar changes month by swiping left and right', async ({ page }) => {
  await mockApi(page)
  await page.getByRole('link', { name: '履歴', exact: true }).click()
  const now = new Date()
  const label = (d: Date) => `${d.getFullYear()}年${d.getMonth() + 1}月`
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  await expect(page.getByText(label(now), { exact: true })).toBeVisible()
  const calendar = page.getByLabel(/スワイプで月を切り替え/)
  const swipe = async (dx: number) => {
    // Wait for the previous slide animation to finish so the swipe starts on the calendar.
    await expect.poll(() => calendar.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/)
    const box = (await calendar.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(x + dx * step / 10, y)
    await page.mouse.up()
  }
  await swipe(150)
  await expect(page.getByText(label(previous), { exact: true })).toBeVisible()
  await swipe(-150)
  await expect(page.getByText(label(now), { exact: true })).toBeVisible()
  await swipe(-150)
  await expect(page.getByText(label(now), { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('inline memo keeps the set list, fits above the keyboard and retains failed saves', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const data = await mockApi(page)
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await enterWheelValue(page, '重量', '82.3')
  await enterWheelValue(page, '回数', '7')
  // The entry area has no memo field; memos are added to a recorded set.
  await expect(page.getByPlaceholder(/メモ（任意）/)).toHaveCount(0)
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(1)
  await page.getByRole('button', { name: 'セット完了', exact: true }).click()
  await expect.poll(() => data.sets.length).toBe(2)
  await page.getByRole('button', { name: /のメモを追加/ }).first().click()
  const sheet = page.getByRole('form', { name: 'セットのメモ' })
  const memo = page.getByRole('textbox', { name: 'セットのメモ' })
  await expect(sheet).toContainText('ベンチプレス · 1set · 82.3kg × 7回')
  await expect(page.getByRole('region', { name: 'セット入力', includeHidden: true })).toHaveCount(0)
  await expect(memo).toBeFocused()
  await expect(page.getByRole('dialog', { name: 'セットのメモ' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /2set.*のメモを追加/ })).toBeVisible()
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')

  // iOS zooms the page when a focused field is under 16px.
  const fontSize = await memo.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(fontSize).toBeGreaterThanOrEqual(16)

  const longMemo = Array.from({ length: 15 }, (_, i) => `肩甲骨を寄せる${i + 1}`).join('\n')
  await memo.fill(longMemo)
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    // iOS keyboard, including the visual viewport's scroll offset.
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 360 })
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, get: () => 48 })
      window.visualViewport!.dispatchEvent(new Event('resize'))
    })
    await expect.poll(async () => { const box = (await sheet.boundingBox())!; return box.y + box.height }).toBeLessThanOrEqual(408)
    const box = (await memo.boundingBox())!
    const saveBox = (await sheet.getByRole('button', { name: '保存', exact: true }).boundingBox())!
    expect(box.y + box.height).toBeLessThan(saveBox.y)
    expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(408)
    expect(saveBox.height).toBeGreaterThanOrEqual(56)
    await expect(sheet.getByRole('button', { name: '入力を閉じる' })).toBeInViewport()
    const fieldStyle = await memo.evaluate(el => ({ outline: getComputedStyle(el).outlineStyle, border: getComputedStyle(el).borderColor }))
    expect(fieldStyle.outline).toBe('none')
    expect(fieldStyle.border).toBe('rgb(232, 65, 47)')
    const formBox = (await sheet.boundingBox())!
    expect(box.x).toBeGreaterThan(formBox.x)
    expect(box.x + box.width).toBeLessThan(formBox.x + formBox.width)
    expect(await memo.evaluate((el: HTMLTextAreaElement) => el.scrollHeight > el.clientHeight)).toBe(true)
    await memo.evaluate((el: HTMLTextAreaElement) => { el.scrollTop = el.scrollHeight })
    expect(await memo.evaluate((el: HTMLTextAreaElement) => el.scrollTop)).toBeGreaterThan(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/inline-memo-keyboard-${width}.png`, animations: 'disabled' })
  }
  let writes = 0
  await page.route('https://example.supabase.co/rest/v1/workout_sets**', async route => {
    if (route.request().method() === 'PATCH' && ++writes === 1) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'temporary failure' }) })
    } else await route.fallback()
  })
  await sheet.getByRole('button', { name: '保存', exact: true }).click()
  await expect(sheet.getByRole('alert')).toBeVisible()
  await expect(memo).toHaveValue(longMemo)
  expect(data.sets[0]?.note).toBeFalsy()
  await page.evaluate(() => {
    Reflect.deleteProperty(window.visualViewport!, 'height')
    Reflect.deleteProperty(window.visualViewport!, 'offsetTop')
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await sheet.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => data.sets[0]?.note).toContain('肩甲骨')
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('spinbutton', { name: '重量', exact: true })).toHaveAttribute('aria-valuenow', '82.3')
  await expect(page.getByRole('spinbutton', { name: '回数', exact: true })).toHaveAttribute('aria-valuenow', '7')
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  // Closing an unchanged existing memo returns to recording without another save.
  await page.getByRole('button', { name: /のメモ: / }).click()
  await expect(memo).toHaveValue(longMemo)
  await sheet.getByRole('button', { name: '入力を閉じる' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'セット入力' })).toBeVisible()
  expect(writes).toBe(2)
  expect(errors).toEqual([])
})

test('the record tab is gone and reps are filled from records, then from an estimate', async ({ page }) => {
  const data = await mockApi(page)

  // 過去に 80kg×5 と 80kg×8、直近に 60kg×12 を挙げている
  const past = new Date(Date.now() - 7 * 86400000).toISOString()
  data.workouts.push({ id: 'w-past', user_id: USER, performed_at: past, created_at: past })
  ;([[80, 5], [80, 8], [60, 12]] as const).forEach(([weight_kg, reps], i) =>
    data.sets.push({ id: 'p' + i, workout_id: 'w-past', exercise_id: 'bench', weight_kg, reps, set_index: i + 1, created_at: new Date(Date.parse(past) + i * 1000).toISOString() }))

  await page.goto('/')
  // 記録タブは廃止。ホームのボタンと履歴から入る。
  const tabs = page.getByRole('navigation', { name: 'メイン' })
  await expect(tabs.getByRole('link', { name: '記録', exact: true })).toHaveCount(0)
  await expect(tabs.getByRole('link')).toHaveCount(5)

  await page.getByRole('link', { name: /記録する|続きを記録/ }).click()
  await page.getByRole('button', { name: 'ベンチプレス', exact: true }).click()

  const weight = page.getByRole('spinbutton', { name: '重量', exact: true })
  const reps = page.getByRole('spinbutton', { name: '回数', exact: true })
  // 直近が 60kg×12 なので、その重量の自己ベストである12回が入る
  await expect(weight).toHaveAttribute('aria-valuenow', '60')
  await expect(reps).toHaveAttribute('aria-valuenow', '12')

  // 80kg にすると、その重量の自己ベストである8回に切り替わる
  await enterWheelValue(page, '重量', '80')
  await expect(reps).toHaveAttribute('aria-valuenow', '8')
  // 挙げたことのない重量は、推定1RM（80kg×8 から約99.3kg）から逆算する
  await enterWheelValue(page, '重量', '85')
  await expect(reps).toHaveAttribute('aria-valuenow', '6')  // 推定1RMを超える重量は1回
  await enterWheelValue(page, '重量', '100')
  await expect(reps).toHaveAttribute('aria-valuenow', '1')
})

test('exports the chosen period as markdown, memos included', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const data = await mockApi(page)
  const now = new Date()
  const at = (d: number) => new Date(now.getFullYear(), now.getMonth(), d, 12).toISOString()
  data.workouts.push({ id: 'w-x', user_id: USER, performed_at: at(now.getDate()), created_at: at(now.getDate()) })
  data.sets.push({ id: 'x1', workout_id: 'w-x', exercise_id: 'bench', weight_kg: 80, reps: 5, set_index: 1, note: '肩甲骨を寄せる', created_at: at(now.getDate()) })

  await page.goto('/export')
  const from = page.getByLabel('開始日', { exact: true })
  const to = page.getByLabel('終了日', { exact: true })
  await from.fill('2025-12-31')
  const displayToday = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('/')
  await expect(page.getByText('2025/12/31', { exact: true })).toBeVisible()
  await expect(page.getByText(displayToday, { exact: true })).toBeVisible()
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const startBox = (await from.boundingBox())!
    const endBox = (await to.boundingBox())!
    expect(startBox.height).toBeGreaterThanOrEqual(56)
    expect(endBox.height).toBeGreaterThanOrEqual(56)
    expect(startBox.x).toBeGreaterThanOrEqual(16)
    expect(startBox.x + startBox.width).toBeLessThan(endBox.x)
    expect(endBox.x + endBox.width).toBeLessThanOrEqual(width - 16)
    expect(await page.getByText('2025/12/31', { exact: true }).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    // The transparent native input must receive taps over the displayed date.
    expect(await from.evaluate(el => {
      const box = el.getBoundingClientRect()
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el
    })).toBe(true)
    await page.screenshot({ path: `test-results/export-dates-${width}.png` })
  }
  await from.fill('')
  await page.getByRole('button', { name: 'Markdownを作成', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('開始日と終了日を選んでください')
  await page.getByRole('button', { name: '今月', exact: true }).click()
  await expect(page.getByText(`${now.getFullYear()}/${now.getMonth() + 1}/1`, { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Markdownを作成', exact: true }).click()

  const output = page.getByRole('textbox', { name: 'エクスポートした内容' })
  await expect(output).toContainText('# BARBELL CLUB トレーニング記録')
  await expect(output).toContainText('トレーニング日数: 1日 / 総セット数: 1')
  // 80kg×5 の推定1RM は 90.0kg
  await expect(output).toContainText('| 1 | 80.0 kg | 5 | 90.0 kg | 肩甲骨を寄せる |')
  await expect(page.getByRole('button', { name: 'ファイルで保存' })).toBeVisible()
  expect(errors).toEqual([])
})


test('body composition roundtrip plots both metrics on one chart, edits and deletes past dates from the chart', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  const data = await mockApi(page)
  const date = (daysAgo: number) => {
    const d = new Date()
    d.setDate(d.getDate() - daysAgo)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const today = date(0), past = date(3), older = date(45), oldest = date(240)
  data.bodyweights.push(
    { recorded_on: oldest, bodyweight_kg: 66, body_fat_pct: 18 },
    { recorded_on: older, bodyweight_kg: 68, body_fat_pct: 17 },
    { recorded_on: past, bodyweight_kg: 70, body_fat_pct: 16 },
  )
  await page.goto('/profile')
  await expect(page.getByRole('heading', { name: 'ランキング', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'お気に入りのジムソング' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '記録の入れ方（この端末のみ）' })).toBeVisible()
  await expect(page.getByRole('link', { name: '退会する' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(page.getByLabel('体重（kg）')).toHaveCount(0)
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: '体組成' }).click()
  await expect(page.getByLabel('体重（kg）')).toHaveCount(0)
  await page.getByRole('button', { name: '体重を記録', exact: true }).click()
  await expect(page.getByLabel('体重（kg）')).toHaveValue('70')
  await expect(page.getByLabel('体脂肪率（%）')).toHaveValue('16')
  // The sheet title is the date itself; its calendar button opens a month calendar for past days.
  await expect(page.getByRole('dialog')).not.toContainText('今日の記録')
  await expect(page.getByRole('dialog')).not.toContainText('（今日）')
  await page.getByRole('button', { name: 'カレンダーで日付を選ぶ' }).click()
  await expect(page.getByRole('region', { name: '日付を選ぶ' })).toBeVisible()
  await page.waitForTimeout(400)
  // Months with five or six weeks keep the same height, so the month buttons stay where the finger is.
  const previousMonth = page.getByRole('button', { name: '前の月' })
  const buttonTops: number[] = []
  for (let i = 0; i < 6; i++) {
    buttonTops.push(Math.round((await previousMonth.boundingBox())!.y))
    await previousMonth.click()
  }
  expect(new Set(buttonTops).size).toBe(1)
  await page.screenshot({ path: 'test-results/body-entry-date.png' })
  await page.getByRole('button', { name: 'カレンダーを閉じる' }).click()
  const trend = page.getByRole('region', { name: '推移' })
  const form = page.getByRole('dialog')
  const weightDots = trend.locator('.recharts-line-dots circle[fill="#E8412F"]')
  const fatDots = trend.locator('.recharts-line-dots circle[fill="#3B82F6"]')
  const weightAverage = trend.locator('path.recharts-line-curve[stroke="#E8412F"]')
  const fatAverage = trend.locator('path.recharts-line-curve[stroke="#3B82F6"]')
  // A tap opens one card for that day: its values and the edit button.
  const card = trend.getByRole('region', { name: /^\d+\/\d+(\/\d+)?の記録$/ })
  // Viewport intersection alone can leave a point behind the fixed mobile nav.
  const pointCenter = async (index: number) => {
    const dot = weightDots.nth(index)
    await dot.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await expect.poll(() => dot.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      return Boolean(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        ?.closest('.recharts-wrapper'))
    })).toBe(true)
    const box = (await dot.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const tapPoint = async (index: number) => {
    // A card from an earlier tap can cover the next dot.
    if (await card.count()) await card.getByRole('button', { name: '閉じる' }).click()
    const { x, y } = await pointCenter(index)
    await page.mouse.click(x, y)
  }
  const inspectPoint = async (index: number, ...texts: string[]) => {
    await tapPoint(index)
    for (const text of texts) await expect(card).toContainText(text)
  }
  await expect(page.getByRole('region', { name: '最近の記録' })).toHaveCount(0)
  await expect(trend.getByRole('button', { name: '体脂肪率', exact: true })).toHaveCount(0)
  await expect(trend.getByRole('region', { name: '最新の記録' })).toContainText('体重・左の目盛り')
  await expect(trend.getByRole('region', { name: '最新の記録' })).toContainText('体脂肪率・右の目盛り')
  await page.getByLabel('体重（kg）').fill('70.2')
  await page.getByLabel('体脂肪率（%）').fill('15.4')
  await page.getByRole('button', { name: '記録する', exact: true }).click()
  await expect.poll(() => data.bodyweights.find((b) => b.recorded_on === today)).toMatchObject({ bodyweight_kg: 70.2, body_fat_pct: 15.4 })
  await expect(page.getByRole('status')).toHaveText('記録しました')
  await page.reload()
  await expect(page.getByRole('button', { name: '体重を記録', exact: true })).toBeEnabled()
  const latest = page.getByRole('region', { name: '最新の記録' })
  await expect(latest.getByLabel('体重 70.2kg、前回比 +0.2kg')).toBeVisible()
  await expect(latest.getByLabel('体脂肪率 15.4%、前回比 -0.6%')).toBeVisible()
  await expect(weightDots).toHaveCount(3)
  await expect(fatDots).toHaveCount(3)
  await expect(weightAverage).toHaveCount(1)
  await expect(fatAverage).toHaveCount(1)
  // Tapping a day shows that day's own values (the 7-day averages stay as the lines).
  await inspectPoint(2, '70.2 kg', '15.4 %')
  await expect(card).not.toContainText('70.1')
  await expect(card).not.toContainText('15.7')
  await page.screenshot({ path: 'test-results/body-chart-card.png' })
  // Both Y axes must keep their labels inside the SVG on the 390px mobile viewport.
  const axisLabelsFit = () => trend.locator('svg.recharts-surface').evaluate((svg) => {
    const bounds = svg.getBoundingClientRect()
    const labels = [...svg.querySelectorAll('.recharts-yAxis-tick-labels text')]
    return labels.length > 0 && labels.every((label) => {
      const box = label.getBoundingClientRect()
      return box.left >= bounds.left && box.right <= bounds.right
    })
  })
  await expect.poll(axisLabelsFit).toBe(true)
  await page.screenshot({ path: 'test-results/body-composition-mobile.png', fullPage: true })

  await page.getByRole('button', { name: '体重を記録', exact: true }).click()
  await page.getByLabel('体脂肪率（%）').fill('')
  await page.getByLabel('体重（kg）').fill('70.8')
  await page.getByRole('button', { name: '記録する', exact: true }).click()
  await expect.poll(() => data.bodyweights.find((b) => b.recorded_on === today)).toMatchObject({ bodyweight_kg: 70.8, body_fat_pct: null })
  expect(data.bodyweights).toHaveLength(4)
  await expect(fatDots).toHaveCount(2)
  await expect(latest.getByLabel('体脂肪率 未記録')).toBeVisible()
  await inspectPoint(2, '70.8 kg')
  // Tapping only inspects the day; editing requires the explicit button.
  await tapPoint(1)
  await expect(form).toHaveCount(0)
  await expect(card).toContainText('70 kg')
  await card.getByRole('button', { name: `${past.slice(5).replace('-', '/')}の記録を編集` }).click()
  await expect(form.getByRole('heading')).toContainText(past.replaceAll('-', '/'))
  await expect(page.getByLabel('体重（kg）')).toHaveValue('70')
  await page.getByLabel('体重（kg）').fill('71')
  await page.getByRole('button', { name: '記録する', exact: true }).click()
  await expect.poll(() => data.bodyweights.find((b) => b.recorded_on === past)).toMatchObject({ bodyweight_kg: 71, body_fat_pct: 16 })
  await expect(form).toHaveCount(0)
  await page.getByRole('button', { name: '体重を記録', exact: true }).click()
  await expect(page.getByLabel('体重（kg）')).toHaveValue('70.8')
  await page.getByRole('button', { name: '入力を閉じる' }).click()
  await expect(weightDots).toHaveCount(3)
  await page.getByRole('button', { name: '全期間', exact: true }).click()
  await expect(weightDots).toHaveCount(4)
  await inspectPoint(2, '71 kg', '16 %')
  // Deleting asks once more before removing the day.
  await card.getByRole('button', { name: `${past.slice(5).replace('-', '/')}の記録を編集` }).click()
  await expect(form.getByRole('heading')).toContainText(past.replaceAll('-', '/'))
  await form.getByRole('button', { name: `${past} の記録を削除` }).click()
  expect(data.bodyweights.some((b) => b.recorded_on === past)).toBe(true)
  await form.getByRole('button', { name: '削除する', exact: true }).click()
  await expect.poll(() => data.bodyweights.some((b) => b.recorded_on === past)).toBe(false)
  await expect(weightDots).toHaveCount(2)
  await expect(form).toHaveCount(0)
  await inspectPoint(1, '70.8 kg')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('a new user starts from BIG3 bests entered on home and sees them in BIG3', async ({ page }) => {
  const data = await mockApi(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '前のアプリから乗り換え？' })).toBeVisible()
  const start = page.getByRole('link', { name: 'ベストを入れて始める' })
  expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(56)
  await start.click()

  await page.getByLabel('スクワットの重量').fill('140')
  await page.getByLabel('ベンチプレスの重量').fill('100')
  await page.getByLabel('ベンチプレスの回数').fill('5')
  await expect(page.getByText('2種目の合計')).toBeVisible()
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByRole('button', { name: 'BIG3を登録' }).click()

  await expect(page).toHaveURL(/\/big3$/)
  // BIG3 shows each lift's estimate (the total appears only once all three lifts exist).
  const score = page.getByRole('region', { name: 'Big3スコア' })
  await expect(score).toContainText('スクワット140kg')
  await expect(score).toContainText('ベンチプレス112.5kg')
  expect(data.sets.map((s) => [s.exercise_id, s.weight_kg, s.reps, s.set_index]).sort()).toEqual([['bench', 100, 5, 1], ['squat', 140, 1, 1]])
  expect(data.workouts).toHaveLength(1)

  await page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: 'ホーム', exact: true }).click()
  await expect(page.getByRole('region', { name: '今月のトレーニング' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '前のアプリから乗り換え？' })).toHaveCount(0)
})

test('list input keeps rows on the phone without signal and sends them when it is back', async ({ page }) => {
  const data = await mockApi(page, true)
  await page.getByRole('button', { name: 'プロフィールメニュー' }).click()
  await page.getByRole('link', { name: 'プロフィールを編集' }).click()
  // The segmented control hides the radio itself, so tap its label like a person would
  await page.locator('label').filter({ has: page.getByRole('radio', { name: /一覧/ }) }).click()
  await expect(page.getByRole('radio', { name: /一覧/ })).toBeChecked()
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ' }).click()
  await page.getByRole('link', { name: /記録する/ }).click()
  await page.getByRole('region', { name: '胸の種目' }).getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  // The phone reports it is offline, and a weak signal drops what it still tries to send.
  const dropped = (route: import('@playwright/test').Route) => route.abort('internetdisconnected')
  await page.route('**/rest/v1/workout_sets*', dropped)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    window.dispatchEvent(new Event('offline'))
  })
  await expect(page.getByRole('alert')).toContainText('つながったら自動で送ります')
  await page.getByLabel('1セット目の重さ', { exact: true }).fill('100')
  await page.getByLabel('1セット目の回数', { exact: true }).fill('5')
  await page.getByRole('button', { name: 'セットを追加' }).click()
  await page.getByLabel('2セット目の重さ', { exact: true }).fill('100')
  await page.getByLabel('2セット目の回数', { exact: true }).fill('3')
  await page.getByRole('button', { name: '今日の記録に戻る', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ベンチプレスの記録を開く' })).toBeVisible()
  await expect(page.getByText('未送信', { exact: true })).toHaveCount(2)
  expect(data.sets.filter((s) => s.workout_id !== 'previous')).toHaveLength(0)
  await page.screenshot({ path: 'test-results/list-offline-queued.png' })
  await page.unroute('**/rest/v1/workout_sets*', dropped)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    window.dispatchEvent(new Event('online'))
  })
  await expect.poll(() => data.sets.filter((s) => s.workout_id !== 'previous').map((s) => [s.set_index, s.weight_kg, s.reps])).toEqual([[1, 100, 5], [2, 100, 3]])
  await expect(page.getByText('未送信', { exact: true })).toHaveCount(0)
})

test('list input saves typed rows when a set is added and when the exercise is changed', async ({ page }) => {
  const data = await mockApi(page, true)
  await page.getByRole('button', { name: 'プロフィールメニュー' }).click()
  await page.getByRole('link', { name: 'プロフィールを編集' }).click()
  // The segmented control hides the radio itself, so tap its label like a person would
  await page.locator('label').filter({ has: page.getByRole('radio', { name: /一覧/ }) }).click()
  await expect(page.getByRole('radio', { name: /一覧/ })).toBeChecked()
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ' }).click()
  await page.getByRole('link', { name: /記録する/ }).click()
  await expect(page.getByRole('region', { name: '胸の種目' })).toBeVisible()
  await page.getByRole('region', { name: '胸の種目' }).getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await expect(page.getByRole('region', { name: '前回の記録' })).toContainText('80.0 kg × 8 回')
  await page.getByLabel('1セット目の重さ', { exact: true }).fill('100')
  await page.getByLabel('1セット目の回数', { exact: true }).fill('5')
  await page.getByRole('button', { name: 'セットを追加' }).click()
  await page.getByRole('button', { name: '2セット目の重さを上の行から写す' }).click()
  await expect(page.getByLabel('2セット目の重さ', { exact: true })).toHaveValue('100')
  await page.getByLabel('2セット目の回数', { exact: true }).fill('3')
  await page.getByLabel('2セット目のメモ', { exact: true }).fill('最後は補助あり')
  // The first set was saved when the second row was added; the second waits until it is left.
  expect(data.sets.filter((s) => s.workout_id !== 'previous').map((s) => [s.set_index, s.weight_kg, s.reps])).toEqual([[1, 100, 5]])
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/list-input-${width}.png` })
  }
  await page.getByRole('button', { name: '今日の記録に戻る', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ベンチプレスの記録を開く' })).toBeVisible()
  expect(data.sets.filter((s) => s.workout_id !== 'previous').map((s) => [s.set_index, s.weight_kg, s.reps, s.note ?? null]))
    .toEqual([[1, 100, 5, null], [2, 100, 3, '最後は補助あり']])
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/list-picker-${width}.png`, fullPage: true })
  }
  await page.getByRole('button', { name: '種目を追加' }).click()
  await expect(page.getByRole('region', { name: '胸の種目' })).toBeVisible()
  await page.screenshot({ path: 'test-results/list-choose-390.png' })
  await page.getByRole('button', { name: '戻る' }).click()
  // Coming back to the exercise lists the saved rows for correction.
  await page.getByRole('button', { name: 'ベンチプレスの記録を開く' }).click()
  await expect(page.getByLabel('2セット目の回数', { exact: true })).toHaveValue('3')

  // Editing the day from history uses the same table instead of the dials.
  await page.goto('/history/' + data.workouts.at(-1)!.id)
  await expect(page.getByLabel('2セット目の回数', { exact: true })).toHaveValue('3')
  await expect(page.getByRole('spinbutton')).toHaveCount(0)
  await page.getByLabel('2セット目の回数', { exact: true }).fill('4')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/list-history-${width}.png` })
  }
  await page.getByRole('button', { name: '保存して履歴に戻る' }).click()
  await expect(page).toHaveURL(/\/history\?date=/)
  expect(data.sets.find((s) => s.set_index === 2 && s.workout_id !== 'previous')?.reps).toBe(4)
})

test('list input screens have their own screen IDs', async ({ page }) => {
  await mockApi(page, false, true)
  await page.getByRole('button', { name: 'プロフィールメニュー' }).click()
  await page.getByRole('switch', { name: /画面IDを表示/ }).click()
  await page.getByRole('link', { name: 'プロフィールを編集' }).click()
  // The segmented control hides the radio itself, so tap its label like a person would
  await page.locator('label').filter({ has: page.getByRole('radio', { name: /一覧/ }) }).click()
  await expect(page.getByRole('radio', { name: /一覧/ })).toBeChecked()
  await page.getByRole('link', { name: 'BARBELL CLUB トップへ' }).click()
  await page.getByRole('link', { name: /記録する/ }).click()
  await expect(page.getByLabel('画面ID REC-04をコピー')).toBeVisible()
  await page.getByRole('region', { name: '胸の種目' }).getByRole('button', { name: 'ベンチプレス', exact: true }).click()
  await expect(page.getByLabel('画面ID REC-05をコピー')).toBeVisible()
  await page.getByLabel('1セット目の重さ', { exact: true }).fill('60')
  await page.getByLabel('1セット目の回数', { exact: true }).fill('5')
  await page.getByRole('button', { name: '今日の記録に戻る' }).click()
  await expect(page.getByLabel('画面ID REC-03をコピー')).toBeVisible()
})

test('a profile photo is cropped to a small square, uploaded for a long cache and shown as the icon', async ({ page }) => {
  await mockApi(page)
  let upload: { path: string; body: Buffer; contentType: string } | null = null
  let savedIcon = 'initials'
  await page.route('https://example.supabase.co/rest/v1/community_profiles**', (route) => route.fulfill({
    json: { user_id: USER, display_name: 'テストユーザー', icon: savedIcon, bio: '', global_ranking: false, dots_opt_in: false, dots_formula: null },
  }))
  await page.route('https://example.supabase.co/rest/v1/rpc/save_glog_profile', async (route) => {
    savedIcon = route.request().postDataJSON().p_icon
    await route.fulfill({ status: 204, body: '' })
  })
  await page.route(/https:\/\/example\.supabase\.co\/storage\/v1\/object\/avatars\//, async (route) => {
    const request = route.request()
    upload = { path: new URL(request.url()).pathname, body: request.postDataBuffer()!, contentType: request.headers()['content-type'] ?? '' }
    await route.fulfill({ json: { Key: 'avatars/x', Id: 'x' } })
  })
  await page.route(/https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/avatars\//, (route) => {
    // The upload is multipart: serve the image part back as the stored file.
    const boundary = upload!.contentType.split('boundary=')[1]
    const raw = upload!.body.toString('latin1')
    const part = raw.split(`--${boundary}`).find((p) => /content-type: image\//i.test(p))!
    const image = Buffer.from(part.slice(part.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, ''), 'latin1')
    const type = /content-type: (image\/\w+)/i.exec(part)![1]
    return route.fulfill({ body: image, contentType: type, headers: { 'cache-control': 'max-age=31536000' } })
  })
  await page.goto('/profile')
  // A wide 800×400 picture: the saved icon must be a 256px square.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 400
    const context = canvas.getContext('2d')!
    context.fillStyle = '#3B82F6'; context.fillRect(0, 0, 800, 400)
    context.fillStyle = '#E8412F'; context.fillRect(200, 0, 400, 400)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.locator('input[type="file"]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  // The cropper starts on the centered square; dragging the picture right moves the circle to its left edge.
  const frame = page.getByRole('application', { name: /写真の範囲/ })
  const picture = frame.locator('img')
  await expect(picture).toBeVisible()
  const inset = (await frame.boundingBox())!.width * (1 - 0.78) / 2
  expect(await picture.evaluate((img: HTMLImageElement) => parseFloat(img.style.left))).toBeLessThan(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/profile-photo-crop.png' })
  const box = (await frame.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => parseFloat(img.style.left))).toBeCloseTo(inset, 1)
  await page.getByRole('slider', { name: '大きさ' }).fill('2')
  await page.getByRole('button', { name: 'この範囲にする' }).click()
  await expect(page.getByRole('button', { name: '写真を選び直す' })).toBeVisible()
  await page.getByRole('button', { name: 'プロフィールを保存' }).click()
  await expect(page.getByRole('status')).toHaveText('保存しました')
  expect(upload!.path).toMatch(new RegExp(`/avatars/${USER}/[0-9a-f-]{36}\\.(webp|jpg)$`))
  expect(upload!.body.toString('latin1')).toContain('31536000')
  expect(savedIcon).toBe(`photo:${upload!.path.split('/avatars/')[1]}`)
  // The picker shows the stored square photo, decoded at 256px.
  const size = await page.getByRole('button', { name: '写真を選び直す' }).locator('img').evaluate(async (img: HTMLImageElement) => {
    if (!img.complete) await new Promise((resolve) => { img.onload = resolve })
    return [img.naturalWidth, img.naturalHeight]
  })
  expect(size).toEqual([256, 256])
  await page.getByRole('group', { name: 'アイコン' }).screenshot({ path: 'test-results/profile-photo.png' })
  // The preset choices start with the muscle silhouette; the target and bolt icons are gone.
  await expect(page.getByRole('group', { name: 'アイコン' }).getByRole('button').first()).toHaveAccessibleName('筋肉')
  await expect(page.getByRole('button', { name: '稲妻' })).toHaveCount(0)
})
