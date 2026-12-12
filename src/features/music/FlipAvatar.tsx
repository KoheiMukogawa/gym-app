import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../profile/Avatar'
import { artworkAt, type FavoriteSong } from './songs'

const FLIP_MS = 700
const HOLD_MS = 4500
const BACKFACE = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' } as const

function reducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * アイコンと、お気に入りのジムソングのジャケット（円形）が表裏になった丸い表示。
 * 曲があるときだけ、時間がたつとゆっくり回って入れ替わり、押しても回る。曲が無いときは今までのアイコンのまま。
 * 「動きを減らす」設定の人は自動では回らない。ランキングの一覧では使わない（人数が多いと見にくいため。内訳画面だけ）。
 */
export function FlipAvatar({ icon, name, song, size = 64, playing = false }: {
  icon?: string; name?: string; song?: FavoriteSong | null; size?: number
  /** 曲を再生している間は、ジャケットの面に返して、レコードのようにゆっくり回し続ける */
  playing?: boolean
}) {
  const [flipped, setFlipped] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const songId = song?.id
  const showCover = playing || flipped
  // 再生が始まったら、自動のめくりの途中の状態は捨てる（止めたときはアイコンの面に戻る）
  useEffect(() => { if (playing) setFlipped(false) }, [playing])

  useEffect(() => {
    if (songId === undefined || reducedMotion()) { setFlipped(false); return }
    let active = true
    const schedule = (delay: number) => {
      timer.current = setTimeout(() => {
        if (!active) return
        setFlipped((f) => !f)
        schedule(HOLD_MS)
      }, delay)
    }
    schedule(1500 + Math.random() * HOLD_MS)
    return () => { active = false; clearTimeout(timer.current) }
  }, [songId])

  const box = { width: size, height: size }
  if (!song) return <span className="inline-flex shrink-0" style={box}><Avatar icon={icon} name={name} size="h-full w-full" /></span>

  const disc = <span className="relative block h-full w-full" data-flipped={showCover}
    style={{ transformStyle: 'preserve-3d', transform: showCover ? 'rotateY(180deg)' : 'none', transition: reducedMotion() ? 'none' : `transform ${FLIP_MS}ms ease-in-out` }}>
    <span className="absolute inset-0" style={BACKFACE}><Avatar icon={icon} name={name} size="h-full w-full" /></span>
    <span className="absolute inset-0 overflow-hidden rounded-full border border-border bg-surface" style={{ ...BACKFACE, transform: 'rotateY(180deg)' }} aria-hidden="true">
      <span className={`absolute inset-0 ${playing ? 'record-spin' : ''}`}>
        <img src={artworkAt(song.artwork, 200)} alt="" decoding="async" className="h-full w-full object-cover" />
        {/* レコードのように、真ん中に小さな穴 */}
        <span className="absolute left-1/2 top-1/2 h-[18%] w-[18%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-bg" />
      </span>
    </span>
  </span>

  return <button type="button" aria-label={showCover ? 'アイコンを表示' : 'ジムソングのジャケットを表示'} aria-pressed={showCover} disabled={playing}
    onClick={() => { clearTimeout(timer.current); setFlipped((f) => !f) }}
    className="inline-block shrink-0 rounded-full active:opacity-80" style={{ ...box, perspective: 600 }}>{disc}</button>
}
