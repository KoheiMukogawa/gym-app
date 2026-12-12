import { useEffect, useState } from 'react'
import { lookupPreviewUrl, type FavoriteSong } from './songs'
import { stopPreview, togglePreview, usePreviewState } from './previewPlayer'

/** 30秒のプレビューの再生ボタン。取り出せなかったときは押せなくして理由を出す。 */
export function SongPreviewButton({ song }: { song: FavoriteSong }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  const preview = usePreviewState()
  useEffect(() => {
    let active = true
    setUrl(undefined)
    lookupPreviewUrl(song.id).then((u) => { if (active) setUrl(u) }).catch(() => { if (active) setUrl(null) })
    return () => { active = false; if (preview?.id === song.id) stopPreview() }
    // 曲が変わる・画面を閉じるときだけ止める
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song.id])
  const playing = preview?.id === song.id && preview.status === 'playing'
  const failed = preview?.id === song.id && preview.status === 'error'
  const unavailable = url === null || failed
  return <span className="flex min-w-0 items-center gap-2">
    <button type="button" aria-label={playing ? `${song.title}の再生を止める` : `${song.title}を30秒再生`} aria-pressed={playing}
      disabled={!url} onClick={() => { if (url) togglePreview(song.id, url) }}
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent text-white active:brightness-90 disabled:opacity-40">
      {playing
        ? <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
        : <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>}
    </button>
    {unavailable && <span role="status" className="text-xs text-muted">{failed ? '再生できませんでした' : 'プレビューがありません'}</span>}
  </span>
}
