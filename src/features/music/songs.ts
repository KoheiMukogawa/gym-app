import { InputError, TimeoutError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'

/** ランキングやプロフィールに出す、お気に入りのジムソング（iTunesの曲の情報）。保存するのはこの4つだけ。 */
export type FavoriteSong = { id: number; title: string; artist: string; artwork: string }

// DBの制約（community_profiles_song_check）と同じ。Appleの画像のホストだけを使う
const ARTWORK = /^https:\/\/is\d+-ssl\.mzstatic\.com\/[A-Za-z0-9._/~%+-]+$/
const SEARCH = 'https://itunes.apple.com/search'
const LOOKUP = 'https://itunes.apple.com/lookup'
const RESULT_LIMIT = 10
const TIMEOUT_MS = 10_000

type ItunesTrack = { wrapperType?: string; kind?: string; trackId?: unknown; trackName?: unknown; artistName?: unknown; artworkUrl100?: unknown; previewUrl?: unknown }

/** iTunesの応答から、登録できる曲だけを取り出す（ジャケットが無い・長すぎるものは外す） */
export function parseSongs(data: unknown): FavoriteSong[] {
  const results = (data as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const songs: FavoriteSong[] = []
  for (const item of results as ItunesTrack[]) {
    if (item?.kind !== 'song' || typeof item.trackId !== 'number' || item.trackId <= 0 || !Number.isSafeInteger(item.trackId)) continue
    const title = typeof item.trackName === 'string' ? item.trackName.trim().slice(0, 100) : ''
    const artist = typeof item.artistName === 'string' ? item.artistName.trim().slice(0, 100) : ''
    const artwork = item.artworkUrl100
    if (!title || !artist || typeof artwork !== 'string' || artwork.length > 300 || !ARTWORK.test(artwork)) continue
    if (songs.some((s) => s.id === item.trackId)) continue
    songs.push({ id: item.trackId, title, artist, artwork })
  }
  return songs
}

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new InputError('曲の検索に失敗しました。時間をおいてお試しください。')
    return await response.json()
  } catch (e) {
    if (controller.signal.aborted) throw new TimeoutError('timeout')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

export async function searchSongs(term: string): Promise<FavoriteSong[]> {
  const query = term.trim()
  if (!query) return []
  // media=music は付けない。iPhoneからの検索に限って、Apple がミュージックアプリを開く musics:// へ転送し、通信が失敗するため（entity=song だけで曲だけが返る）
  const params = new URLSearchParams({ term: query, entity: 'song', country: 'JP', lang: 'ja_jp', limit: String(RESULT_LIMIT) })
  return parseSongs(await getJson(`${SEARCH}?${params}`))
}

// 再生のたびに取り直さないよう、同じ曲はこの画面を開いている間だけ覚える。URLは保存しない
const previews = new Map<number, Promise<string | null>>()

/** 30秒のプレビューのURL。無ければ null */
export function lookupPreviewUrl(id: number): Promise<string | null> {
  const known = previews.get(id)
  if (known) return known
  const params = new URLSearchParams({ id: String(id), country: 'JP' })
  const task = getJson(`${LOOKUP}?${params}`).then((data) => {
    const first = ((data as { results?: ItunesTrack[] } | null)?.results ?? []).find((r) => r?.kind === 'song')
    const url = first?.previewUrl
    return typeof url === 'string' && url.startsWith('https://') ? url : null
  })
  previews.set(id, task)
  task.catch(() => { previews.delete(id) })
  return task
}

/** 一覧やシートで使う大きさに合わせたジャケットのURL（保存しているのは100pxのもの） */
export function artworkAt(url: string, size: number): string {
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`)
}

export function appleMusicUrl(id: number): string {
  return `https://music.apple.com/jp/song/${id}`
}

/** 曲を保存する。null で外す */
export async function saveFavoriteSong(song: FavoriteSong | null): Promise<void> {
  const { error } = await supabase.rpc('save_favorite_song', {
    p_id: song?.id ?? null, p_title: song?.title ?? null, p_artist: song?.artist ?? null, p_artwork: song?.artwork ?? null,
  })
  if (error) throw error
}

/** ランキングの関数が返す曲（無ければ null）。古い応答や形の違うものは無いものとして扱う */
export function songFrom(value: unknown): FavoriteSong | null {
  const v = value as Partial<FavoriteSong> | null
  if (!v || typeof v.id !== 'number' || typeof v.title !== 'string' || typeof v.artist !== 'string' || typeof v.artwork !== 'string') return null
  return ARTWORK.test(v.artwork) ? { id: v.id, title: v.title, artist: v.artist, artwork: v.artwork } : null
}
