import { useEffect, useState } from 'react'
import { appleMusicUrl, lookupPreviewUrl, type FavoriteSong } from './songs'
import { SlidingText } from '../../components/ui/SlidingText'
import { stopPreview, togglePreview, usePreviewState } from './previewPlayer'

/**
 * 内訳画面の、名前の下の1行「▶ 曲名 - 歌手 ↗」。行全体が30秒のプレビューの再生ボタンで、右端の「↗」だけがApple Musicを開く。
 * プレビューが無い曲は押せなくして、理由を出す。
 */
export function SongPlayRow({ song }: { song: FavoriteSong }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  const preview = usePreviewState()
  useEffect(() => {
    let active = true
    setUrl(undefined)
    lookupPreviewUrl(song.id).then((u) => { if (active) setUrl(u) }).catch(() => { if (active) setUrl(null) })
    return () => { active = false; stopPreview() }
  }, [song.id])
  const playing = preview?.id === song.id && preview.status === 'playing'
  const failed = preview?.id === song.id && preview.status === 'error'
  const unavailable = url === null || failed
  // 上下の余白は、押せる範囲（高さ44px）が名前の行と重なるぶんだけ詰めて、見た目の高さを丸の中におさめる
  return <span className="-my-1.5 flex min-w-0 items-center">
    <button type="button" aria-label={playing ? `${song.title}の再生を止める` : `${song.title}を30秒再生`} aria-pressed={playing}
      disabled={!url} onClick={() => { if (url) togglePreview(song.id, url) }}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm font-normal text-muted active:opacity-70 disabled:opacity-60">
      <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${url ? 'border-fg/50 text-fg' : 'border-border text-muted/60'}`}>
        {playing
          ? <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          : <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><polygon points="8.5,5.5 19,12 8.5,18.5" /></svg>}
      </span>
      <SlidingText className="flex-1">{`${song.title} - ${song.artist}`}</SlidingText>
    </button>
    <a href={appleMusicUrl(song.id)} target="_blank" rel="noopener noreferrer" aria-label="Apple Musicで開く"
      className="flex h-11 w-11 shrink-0 items-center justify-center text-muted">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
    </a>
    {unavailable && <span role="status" className="sr-only">{failed ? '再生できませんでした' : 'プレビューがありません'}</span>}
  </span>
}
