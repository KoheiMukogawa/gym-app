import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Spinner } from '../../components/ui/Spinner'
import { toMessage } from '../../lib/errors'
import { artworkAt, searchSongs, type FavoriteSong } from './songs'

const DEBOUNCE_MS = 400

/** 曲名かアーティストで探して、1曲選ぶシート。検索はAppleのiTunes検索を使う。 */
export function SongPicker({ onSelect, onClose }: { onSelect: (song: FavoriteSong) => void; onClose: () => void }) {
  const [term, setTerm] = useState('')
  const [songs, setSongs] = useState<FavoriteSong[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const query = term.trim()
    if (!query) { setSongs(null); setLoading(false); setError(null); return }
    let active = true
    setLoading(true); setError(null)
    const timer = setTimeout(() => {
      searchSongs(query)
        .then((list) => { if (active) setSongs(list) })
        .catch((e: unknown) => { if (active) { setSongs(null); setError(toMessage(e)) } })
        .finally(() => { if (active) setLoading(false) })
    }, DEBOUNCE_MS)
    return () => { active = false; clearTimeout(timer) }
  }, [term, attempt])

  return <BottomSheet title="お気に入りのジムソング" closeLabel="閉じる" onDismiss={onClose} initialFocusRef={input}>
    {/* 結果が出ても、シートの高さと上端の位置が変わらないよう高さを固定する（キーボードで画面が狭いときだけ縮む） */}
    <div className="flex h-[min(32rem,62dvh)] min-h-0 shrink flex-col gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <input ref={input} type="search" aria-label="曲名かアーティスト名" placeholder="曲名かアーティスト名" value={term} maxLength={100}
        onChange={(e) => setTerm(e.target.value)} enterKeyHint="search" autoCapitalize="none"
        className="min-h-14 w-full rounded-xl border border-border bg-bg px-4 text-fg" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? <div className="space-y-2">
          <p role="alert" className="text-sm text-accent">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-14 text-sm text-accent">もう一度検索</button>
        </div>
          : loading ? <Spinner />
            : songs === null ? <p className="py-6 text-center text-sm text-muted">聴きたいジムソングを探して選んでください</p>
              : songs.length === 0 ? <p className="py-6 text-center text-sm text-muted">見つかりませんでした</p>
                : <ul className="divide-y divide-border">{songs.map((song) => <li key={song.id}>
                  <button type="button" onClick={() => onSelect(song)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left active:bg-border">
                    <img src={artworkAt(song.artwork, 100)} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-md bg-border" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-base">{song.title}</span><span className="block truncate text-xs text-muted">{song.artist}</span></span>
                  </button>
                </li>)}</ul>}
      </div>
      <p className="text-xs text-muted">曲の情報とプレビューはApple Musicのものです。</p>
    </div>
  </BottomSheet>
}
