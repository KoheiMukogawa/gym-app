import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }))
vi.mock('./songs', async (original) => ({ ...await original<typeof import('./songs')>(), lookupPreviewUrl: lookup }))
import { SongPreviewButton } from './SongPreviewButton'
import { stopPreview } from './previewPlayer'

const SONG = { id: 1, title: 'Lose Yourself', artist: 'エミネム', artwork: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }
const OTHER = { ...SONG, id: 2, title: 'Stan' }

const players: { src: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; onended: (() => void) | null }[] = []
beforeEach(() => {
  players.length = 0
  lookup.mockReset()
  lookup.mockImplementation(async (id: number) => `https://audio.test/${id}.m4a`)
  vi.stubGlobal('Audio', function (this: unknown, src: string) {
    const player = { src, play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(), onended: null as (() => void) | null, onerror: null }
    players.push(player)
    return player
  })
  act(() => stopPreview())
})

describe('SongPreviewButton', () => {
  it('plays the preview when pressed and stops when pressed again', async () => {
    const user = userEvent.setup()
    render(<SongPreviewButton song={SONG} />)
    const button = await screen.findByRole('button', { name: 'Lose Yourselfを30秒再生' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    expect(players).toHaveLength(1)
    expect(players[0].src).toBe('https://audio.test/1.m4a')
    expect(players[0].play).toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Lose Yourselfの再生を止める' }))
    expect(players[0].pause).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Lose Yourselfを30秒再生' })).toBeInTheDocument()
  })

  it('plays one song at a time', async () => {
    const user = userEvent.setup()
    render(<><SongPreviewButton song={SONG} /><SongPreviewButton song={OTHER} /></>)
    const first = await screen.findByRole('button', { name: 'Lose Yourselfを30秒再生' })
    const second = await screen.findByRole('button', { name: 'Stanを30秒再生' })
    await waitFor(() => { expect(first).toBeEnabled(); expect(second).toBeEnabled() })
    await user.click(first)
    await user.click(second)
    expect(players[0].pause).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Stanの再生を止める' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lose Yourselfを30秒再生' })).toBeInTheDocument()
  })

  it('disables the button and says so when there is no preview', async () => {
    lookup.mockResolvedValue(null)
    render(<SongPreviewButton song={SONG} />)
    expect(await screen.findByText('プレビューがありません')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lose Yourselfを30秒再生' })).toBeDisabled()
  })

  it('stops when the app goes to the background', async () => {
    const user = userEvent.setup()
    render(<SongPreviewButton song={SONG} />)
    const button = await screen.findByRole('button', { name: 'Lose Yourselfを30秒再生' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(players[0].pause).toHaveBeenCalled()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })
})
