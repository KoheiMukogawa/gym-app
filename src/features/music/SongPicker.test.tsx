import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('./songs', async (original) => ({ ...await original<typeof import('./songs')>(), searchSongs: search }))
import { SongPicker } from './SongPicker'

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})
const SONG = { id: 1, title: 'Lose Yourself', artist: 'エミネム', artwork: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }

beforeEach(() => { search.mockReset() })

describe('SongPicker', () => {
  it('searches as you type and returns the chosen song', async () => {
    search.mockResolvedValue([SONG])
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<SongPicker onSelect={onSelect} onClose={vi.fn()} />)
    expect(screen.getByText('聴きたいジムソングを探して選んでください')).toBeInTheDocument()
    await user.type(screen.getByLabelText('曲名かアーティスト名'), 'エミネム')
    await user.click(await screen.findByRole('button', { name: /Lose Yourself/ }))
    expect(search).toHaveBeenLastCalledWith('エミネム')
    expect(onSelect).toHaveBeenCalledWith(SONG)
  })

  it('says so when nothing is found', async () => {
    search.mockResolvedValue([])
    const user = userEvent.setup()
    render(<SongPicker onSelect={vi.fn()} onClose={vi.fn()} />)
    await user.type(screen.getByLabelText('曲名かアーティスト名'), 'zzzz')
    expect(await screen.findByText('見つかりませんでした')).toBeInTheDocument()
  })

  it('shows a failed search with a retry that asks again', async () => {
    search.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const user = userEvent.setup()
    render(<SongPicker onSelect={vi.fn()} onClose={vi.fn()} />)
    await user.type(screen.getByLabelText('曲名かアーティスト名'), 'abc')
    expect(await screen.findByRole('alert')).toHaveTextContent('通信できませんでした')
    search.mockResolvedValue([SONG])
    await user.click(screen.getByRole('button', { name: 'もう一度検索' }))
    expect(await screen.findByRole('button', { name: /Lose Yourself/ })).toBeInTheDocument()
  })
})
