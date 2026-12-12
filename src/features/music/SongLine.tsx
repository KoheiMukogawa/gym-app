import type { FavoriteSong } from './songs'

/** ランキングの行で、名前の下に小さく出す曲。 */
export function SongLine({ song }: { song: FavoriteSong | null | undefined }) {
  if (!song) return null
  return <span className="block truncate text-xs text-muted"><span aria-hidden="true">♪ </span>{song.title}<span className="sr-only">、</span> · {song.artist}</span>
}

/** 自分の行に、曲をまだ登録していないときだけ出す案内（曲名が入る位置に同じ大きさで）。押せるのは内訳画面の中。 */
export function AddSongHint() {
  return <span className="block truncate text-xs text-muted">＋ お気に入りのジムソングを追加</span>
}
