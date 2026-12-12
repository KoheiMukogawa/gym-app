import type { FavoriteSong } from './songs'

/** ランキングの行で、名前の下に小さく出す曲。 */
export function SongLine({ song }: { song: FavoriteSong | null | undefined }) {
  if (!song) return null
  return <span className="block truncate text-xs text-muted"><span aria-hidden="true">♪ </span>{song.title}<span className="sr-only">、</span> · {song.artist}</span>
}
