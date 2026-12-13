import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Member } from './queries'
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})
const { rpc, profile } = vi.hoisted(() => ({ rpc: vi.fn(), profile: vi.fn() }))
vi.mock('./queries', async original => ({ ...await original<typeof import('./queries')>(), profile }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../auth/SessionProvider', () => ({ useSession: () => ({ userId: 'me' }) }))
import { GlobalRanking } from './GlobalRanking'

const member = (user_id: string, display_name: string, over: Partial<Member> = {}): Member => ({
  user_id, display_name, icon: 'bolt', bio: '', total: 500, growth: null, dots: null, dots_opt_in: false,
  lifts: { squat: null, bench: null, deadlift: null }, points: [], ...over,
})
const show = (members: Member[]) => {
  rpc.mockResolvedValue({ data: members, error: null })
  render(<MemoryRouter><GlobalRanking /></MemoryRouter>)
}
const openDots = async () => {
  await screen.findByRole('list')
  await userEvent.click(screen.getByRole('button', { name: 'DOTS' }))
}
beforeEach(() => { vi.clearAllMocks(); profile.mockResolvedValue({ user_id: 'me', display_name: '自分', icon: 'initials', bio: '', global_ranking: true, dots_opt_in: true }) })

it('lists only opted-in members on the DOTS tab with unit-less scores', async () => {
  show([
    member('a', '軽量', { total: 400, dots: 375.5, dots_opt_in: true }),
    member('b', '体重なし', { total: 600, dots: null, dots_opt_in: true }),
    member('c', '非参加', { total: 700 }),
  ])
  expect(await screen.findByText('700 kg')).toBeInTheDocument()
  await openDots()
  const rows = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(rows.map((r) => r.textContent)).toEqual(['1軽量375.5', '—体重なし—'])
  expect(screen.queryByText('非参加')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'DOTS' })).toHaveAttribute('aria-pressed', 'true')
})

it('lets a DOTS non-participant select a formula on the ranking page', async () => {
  profile.mockResolvedValue({ user_id: 'me', display_name: '自分', icon: 'initials', bio: '', global_ranking: true, dots_opt_in: false })
  show([member('me', '自分'), member('a', '軽量', { dots: 375.5, dots_opt_in: true })])
  await openDots()
  await userEvent.click(await screen.findByRole('button', { name: '係数を選んで参加する' }))
  expect(screen.getByRole('radio', { name: '男性用' })).toBeInTheDocument()
  expect(screen.getByText(/公開を選んだ人だけ表示します/)).toBeInTheDocument()
})

it('invites a global non-participant without navigating to profile', async () => {
  profile.mockResolvedValue({ user_id: 'me', display_name: '自分', icon: 'initials', bio: '', global_ranking: false, dots_opt_in: false })
  show([member('a', '軽量', { dots: 375.5, dots_opt_in: true })])
  await userEvent.click(await screen.findByRole('button', { name: '公開して参加する' }))
  expect(screen.getByRole('form', { name: 'ランキングへの参加' })).toBeInTheDocument()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})

it('points a participant without a score to the body tab', async () => {
  show([member('me', '自分', { dots_opt_in: true })])
  await openDots()
  expect(screen.getByRole('link', { name: '3種目それぞれ、記録日の前後60日以内の体重が必要です' })).toHaveAttribute('href', '/body')
})

it('shows no guidance link once the participant has a score', async () => {
  show([member('me', '自分', { dots: 375.5, dots_opt_in: true })])
  await openDots()
  expect(screen.queryByRole('link', { name: /DOTSランキングへの参加/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /体重が必要です/ })).not.toBeInTheDocument()
})

it('keeps a load failure on screen with retry and never claims the user is not participating', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    .mockResolvedValue({ data: [member('me', '自分', { dots: 375.5, dots_opt_in: true })], error: null })
  render(<MemoryRouter><GlobalRanking /></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'DOTS' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /DOTSランキングへの参加/ })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '再試行' }))
  expect(await screen.findByText('375.5')).toBeInTheDocument()
})

it('ranks a single lift under the kg total, including members without all three lifts', async () => {
  show([
    member('a', '三種目', { total: 500, lifts: { squat: 180, bench: 120, deadlift: 200 } }),
    member('b', 'ベンチだけ', { total: null, lifts: { squat: null, bench: 140, deadlift: null } }),
  ])
  await screen.findByRole('list')
  await userEvent.click(screen.getByRole('button', { name: 'ベンチ' }))
  expect(screen.getByRole('button', { name: 'ベンチ' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(screen.getByRole('list')).getAllByRole('listitem').map((r) => r.textContent)).toEqual(['1ベンチだけ140 kg', '2三種目120 kg'])
  await userEvent.click(screen.getByRole('button', { name: 'スクワット' }))
  expect(within(screen.getByRole('list')).getAllByRole('listitem').map((r) => r.textContent)).toEqual(['1三種目180 kg', '—ベンチだけ—'])
  // The lift choice belongs to the kg total; DOTS and growth rank as before.
  await userEvent.click(screen.getByRole('button', { name: 'DOTS' }))
  expect(screen.queryByRole('group', { name: '種目' })).not.toBeInTheDocument()
})

it('opens a member detail with the three published lift values', async () => {
  show([member('a', '参加者', { lifts: { squat: 180, bench: 120, deadlift: 200 } })])
  await userEvent.click(await screen.findByRole('button', { name: /参加者/ }))
  const detail = screen.getByRole('region', { name: '参加者の記録' })
  expect(within(detail).getByText('180 kg')).toBeInTheDocument()
  expect(within(detail).getByText('120 kg')).toBeInTheDocument()
  expect(within(detail).getByText('200 kg')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '閉じる' }))
  expect(screen.queryByRole('region', { name: '参加者の記録' })).not.toBeInTheDocument()
})

it('shows the favorite song under the name, only for people who set one', async () => {
  const song = { id: 1, title: 'Lose Yourself', artist: 'エミネム', artwork: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }
  show([member('a', '曲あり', { song }), member('b', '曲なし', { song: null })])
  await screen.findByRole('list')
  const [withSong, without] = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(withSong).toHaveTextContent('Lose Yourself')
  expect(withSong).toHaveTextContent('エミネム')
  expect(without).not.toHaveTextContent('♪')
})

it('invites only the signed-in person to add a song, and only while they have none', async () => {
  show([member('me', '自分'), member('a', '他人')])
  await screen.findByRole('list')
  const rows = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(rows.filter((r) => r.textContent?.includes('＋ お気に入りのジムソングを追加')).map((r) => r.textContent)).toEqual([expect.stringContaining('自分')])
})

it('does not invite someone who already has a song', async () => {
  const song = { id: 1, title: 'Lose Yourself', artist: 'エミネム', artwork: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }
  show([member('me', '自分', { song })])
  await screen.findByRole('list')
  expect(screen.queryByText('＋ お気に入りのジムソングを追加')).toBeNull()
})
