import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
import { appleMusicUrl, artworkAt, lookupPreviewUrl, parseSongs, saveFavoriteSong, searchSongs, songFrom } from './songs'

const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/08/23/fc/cover.jpg/100x100bb.jpg'
const track = (over: Record<string, unknown> = {}) => ({ kind: 'song', trackId: 1440857781, trackName: 'Lose Yourself', artistName: 'エミネム', artworkUrl100: ART, previewUrl: 'https://audio-ssl.itunes.apple.com/a.m4a', ...over })

describe('parseSongs', () => {
  it('keeps songs with an Apple image and drops the rest', () => {
    const songs = parseSongs({ results: [
      track(),
      track({ trackId: 2, artworkUrl100: 'https://example.com/a.jpg' }),
      track({ trackId: 3, kind: 'music-video' }),
      track({ trackId: 4, trackName: '  ' }),
      track({ trackId: 1440857781 }),
      track({ trackId: 5, trackName: 'あ'.repeat(150) }),
    ] })
    expect(songs.map((s) => s.id)).toEqual([1440857781, 5])
    expect(songs[0]).toEqual({ id: 1440857781, title: 'Lose Yourself', artist: 'エミネム', artwork: ART })
    expect(songs[1].title).toHaveLength(100)
  })

  it('returns nothing for an unexpected response', () => {
    expect(parseSongs(null)).toEqual([])
    expect(parseSongs({ results: 'x' })).toEqual([])
  })
})

describe('iTunes calls', () => {
  const fetchMock = vi.fn()
  beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset() })
  afterEach(() => vi.unstubAllGlobals())

  it('searches Japanese songs, ten at most, and skips empty terms', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [track()] }) })
    expect(await searchSongs('   ')).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await searchSongs('エミネム')).toHaveLength(1)
    const url = new URL(fetchMock.mock.calls[0][0] as string)
    expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search')
    expect(url.searchParams.get('term')).toBe('エミネム')
    expect(url.searchParams.get('country')).toBe('JP')
    expect(url.searchParams.get('limit')).toBe('10')
    // media=music を付けると、iPhoneではミュージックアプリへ転送されて通信が失敗する
    expect(url.searchParams.has('media')).toBe(false)
    expect(url.searchParams.get('entity')).toBe('song')
  })

  it('looks up a preview once per song and only accepts https', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [track({ trackId: 77 })] }) })
    expect(await lookupPreviewUrl(77)).toBe('https://audio-ssl.itunes.apple.com/a.m4a')
    await lookupPreviewUrl(77)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [track({ trackId: 78, previewUrl: 'http://x/a.m4a' })] }) })
    expect(await lookupPreviewUrl(78)).toBeNull()
  })

  it('does not keep a failed lookup, so the next try asks again', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) })
    await expect(lookupPreviewUrl(90)).rejects.toThrow()
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [track({ trackId: 90 })] }) })
    expect(await lookupPreviewUrl(90)).toContain('https://')
  })
})

describe('helpers', () => {
  it('resizes the artwork and builds the Apple Music link', () => {
    expect(artworkAt(ART, 200)).toMatch(/\/200x200bb\.jpg$/)
    expect(appleMusicUrl(12)).toBe('https://music.apple.com/jp/song/12')
  })

  it('reads a ranking song and ignores malformed ones', () => {
    expect(songFrom({ id: 1, title: 't', artist: 'a', artwork: ART })).toEqual({ id: 1, title: 't', artist: 'a', artwork: ART })
    expect(songFrom(null)).toBeNull()
    expect(songFrom({ id: 1, title: 't', artist: 'a', artwork: 'https://evil.test/a.jpg' })).toBeNull()
  })

  it('saves and clears the song through the database function', async () => {
    rpc.mockResolvedValue({ error: null })
    await saveFavoriteSong({ id: 1, title: 't', artist: 'a', artwork: ART })
    expect(rpc).toHaveBeenLastCalledWith('save_favorite_song', { p_id: 1, p_title: 't', p_artist: 'a', p_artwork: ART })
    await saveFavoriteSong(null)
    expect(rpc).toHaveBeenLastCalledWith('save_favorite_song', { p_id: null, p_title: null, p_artist: null, p_artwork: null })
    rpc.mockResolvedValue({ error: { message: 'この曲は登録できません' } })
    await expect(saveFavoriteSong(null)).rejects.toBeTruthy()
  })
})
