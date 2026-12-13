import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FlipAvatar } from './FlipAvatar'

const SONG = { id: 1, title: 'Lose Yourself', artist: 'エミネム', artwork: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }
const flipped = (container: HTMLElement) => container.querySelector('[data-flipped]')?.getAttribute('data-flipped')

function reduceMotion(on: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: on && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }))
}
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); reduceMotion(false) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('FlipAvatar', () => {
  it('is a plain icon without a song', () => {
    const { container } = render(<FlipAvatar icon="muscle" name="太郎" song={null} />)
    expect(container.querySelector('[data-flipped]')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it('turns over by itself, then back, when there is a song', () => {
    // The first turn comes at a random moment (1.5–6s); pin it to 3.75s so a turn near 1.5s
    // does not flip it twice before the checks below
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<FlipAvatar icon="muscle" name="太郎" song={SONG} />)
    expect(flipped(container)).toBe('false')
    act(() => { vi.advanceTimersByTime(6100) })
    expect(flipped(container)).toBe('true')
    act(() => { vi.advanceTimersByTime(4600) })
    expect(flipped(container)).toBe('false')
  })

  it('does not turn by itself for people who reduce motion', () => {
    reduceMotion(true)
    const { container } = render(<FlipAvatar icon="muscle" name="太郎" song={SONG} />)
    act(() => { vi.advanceTimersByTime(30000) })
    expect(flipped(container)).toBe('false')
  })

  it('turns when pressed', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { container } = render(<FlipAvatar icon="muscle" name="太郎" song={SONG} />)
    await user.click(screen.getByRole('button', { name: 'ジムソングのジャケットを表示' }))
    expect(flipped(container)).toBe('true')
    await user.click(screen.getByRole('button', { name: 'アイコンを表示' }))
    expect(flipped(container)).toBe('false')
  })

  it('shows the cover and keeps spinning it while the song plays, and returns to the icon when it stops', () => {
    const { container, rerender } = render(<FlipAvatar icon="muscle" name="太郎" song={SONG} />)
    rerender(<FlipAvatar icon="muscle" name="太郎" song={SONG} playing />)
    expect(flipped(container)).toBe('true')
    expect(container.querySelector('.record-spin')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'アイコンを表示' })).toBeDisabled()
    rerender(<FlipAvatar icon="muscle" name="太郎" song={SONG} />)
    expect(flipped(container)).toBe('false')
    expect(container.querySelector('.record-spin')).toBeNull()
  })
})
