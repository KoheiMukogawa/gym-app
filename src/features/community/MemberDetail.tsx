import { useRef, useState } from 'react'
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { IS_DEMO } from '../../lib/demoMode'
import { useSession } from '../auth/SessionProvider'
import { Avatar } from '../profile/Avatar'
import { FlipAvatar } from '../music/FlipAvatar'
import { blockUser, REPORT_DETAIL_MAX, REPORT_REASONS, reportUser, safetyMessage, type ReportReason } from '../safety/queries'
import { SongPlayRow } from '../music/SongPlayRow'
import { usePreviewState } from '../music/previewPlayer'
import { SongPicker } from '../music/SongPicker'
import { saveFavoriteSong, type FavoriteSong } from '../music/songs'
import { communityMessage } from './queries'
import type { Member } from './queries'

const lifts = [{ key: 'squat', name: 'スクワット' }, { key: 'bench', name: 'ベンチプレス' }, { key: 'deadlift', name: 'デッドリフト' }] as const
const kg = (value: number | null) => value === null ? '—' : `${value} kg`
const REASONS = Object.keys(REPORT_REASONS) as ReportReason[]

type View = 'detail' | 'report' | 'reported' | 'block'

/**
 * ランキングのメンバーの記録。ほかの人には下に「通報する」「ブロックする」を出す（App Storeの審査ガイドライン1.2）。
 * ブロックすると onBlocked で親がその人を一覧から外し、シートを閉じる。
 */
export function MemberDetail({ member, onClose, onBlocked, onSongChange, showHistory = false }: { member: Member; onClose: () => void; onBlocked?: (userId: string) => void; /** 自分の曲を登録したときに、親の一覧を更新する */ onSongChange?: (song: FavoriteSong) => void; showHistory?: boolean }) {
  const { userId } = useSession()
  const [view, setView] = useState<View>('detail')
  const preview = usePreviewState()
  const playing = !!member.song && preview?.id === member.song.id && preview.status === 'playing'
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lock = useRef(false)
  // 自分自身と、紹介ページの見本では出さない
  const canAct = member.user_id !== userId && !IS_DEMO
  // 自分で、まだ曲が無いときは、曲の行の位置から登録できる
  const canAddSong = member.user_id === userId && !member.song && !IS_DEMO
  const [pickingSong, setPickingSong] = useState(false)
  const [songError, setSongError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try { await action() } catch (e) { setError(safetyMessage(e)) } finally { lock.current = false; setBusy(false) }
  }
  const go = (next: View) => { setError(null); setView(next) }

  const detailTitle = <span className="block min-w-0"><span className="flex min-w-0 items-center gap-3"><FlipAvatar icon={member.icon} name={member.display_name} song={member.song} size={64} playing={playing}/><span className="min-w-0"><span className="block break-words leading-6">{member.display_name}</span>{member.song ? <SongPlayRow song={member.song}/> : canAddSong && <button type="button" onClick={() => { setSongError(null); setPickingSong(true) }} className="-my-1.5 flex min-h-11 items-center text-left text-sm font-normal text-muted active:opacity-70">＋ お気に入りのジムソングを追加</button>}</span></span>{member.bio && <span className="mt-3 mb-1 block whitespace-pre-wrap break-words rounded-xl bg-surface px-3 py-2 text-sm font-normal leading-relaxed text-fg">{member.bio}</span>}</span>
  const plainTitle = <span className="flex min-w-0 items-center gap-2 break-words"><Avatar icon={member.icon} name={member.display_name}/> {member.display_name}</span>
  const body = 'space-y-4 overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
  const alert = error && <p role="alert" className="text-sm text-accent">{error}</p>

  if (view === 'report') return <BottomSheet title={plainTitle} closeLabel="閉じる" onDismiss={onClose} dismissible={!busy}>
    <form className={body} aria-label="通報" onSubmit={(e) => { e.preventDefault(); if (reason) void run(async () => { await reportUser(member.user_id, reason, detail); go('reported') }) }}>
      <fieldset className="space-y-1">
        <legend className="mb-2 text-sm font-semibold">通報する理由</legend>
        {REASONS.map((r) => <label key={r} className="flex min-h-14 items-center gap-3 rounded-xl border border-border px-4 text-sm has-[:checked]:border-accent">
          <input type="radio" name="report-reason" value={r} checked={reason === r} disabled={busy} onChange={() => setReason(r)} className="accent-[var(--color-accent)]" />
          {REPORT_REASONS[r]}
        </label>)}
      </fieldset>
      <label className="block text-sm">詳しい内容（任意）
        <textarea value={detail} maxLength={REPORT_DETAIL_MAX} rows={3} disabled={busy} onChange={(e) => setDetail(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border bg-bg p-3 text-sm text-fg" />
      </label>
      <p className="text-xs leading-relaxed text-muted">運営が内容を確認し、利用規約に反していれば名前や画像を削除します。通報したことは相手に知らされません。</p>
      {alert}
      <Button type="submit" disabled={busy || !reason}>{busy ? '送信中…' : '通報する'}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => go('detail')}>キャンセル</Button>
    </form>
  </BottomSheet>

  if (view === 'reported') return <BottomSheet title={plainTitle} closeLabel="閉じる" onDismiss={onClose}>
    <section className={body} aria-label="通報しました">
      <p className="text-sm leading-relaxed">通報しました。運営が確認します。</p>
      <p className="text-sm leading-relaxed text-muted">この人をブロックすると、あなたのランキングに表示されなくなります。</p>
      <Button onClick={() => go('block')}>この人をブロックする</Button>
      <Button variant="ghost" onClick={onClose}>閉じる</Button>
    </section>
  </BottomSheet>

  if (view === 'block') return <BottomSheet title={plainTitle} closeLabel="閉じる" onDismiss={onClose} dismissible={!busy}>
    <section className={body} aria-label="ブロック">
      <p className="text-sm leading-relaxed">{member.display_name}さんをブロックしますか？</p>
      <p className="text-sm leading-relaxed text-muted">全体とコミュニティのランキングに表示されなくなります。相手には知らされません。プロフィールの「ブロックした人」から解除できます。</p>
      {alert}
      <Button disabled={busy} onClick={() => void run(async () => { await blockUser(member.user_id); onBlocked?.(member.user_id); onClose() })}>{busy ? 'ブロック中…' : 'ブロックする'}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => go('detail')}>キャンセル</Button>
    </section>
  </BottomSheet>

  // 通報・ブロックのボタンが高さ56pxで文字が中央にあり余白が足されて見えるので、下は端末の安全領域だけ空ける
  return <>
  <BottomSheet title={detailTitle} label={member.display_name} closeLabel="閉じる" closeAtTopRow onDismiss={onClose}>
    <section className="space-y-4 overflow-y-auto px-5 pb-[max(0.5rem,env(safe-area-inset-bottom))]" aria-label={`${member.display_name}の記録`}>
      {songError && <p role="alert" className="text-sm text-accent">{songError}</p>}
      {lifts.map((lift) => {
        const points = member.points.filter((point) => point.lift === lift.key)
        return <div key={lift.key}>
          <div className="flex justify-between text-sm"><span>{lift.name}</span><strong>{kg(member.lifts[lift.key])}</strong></div>
          {showHistory && points.length >= 2 && <div className="mt-3 h-56"><ResponsiveContainer width="100%" height="100%"><LineChart data={points}><XAxis dataKey="date" tick={{ fill: '#8A8A93', fontSize: 10 }} tickFormatter={(date: string) => date.slice(5)} /><YAxis hide domain={['dataMin - 5', 'dataMax + 5']} /><Tooltip contentStyle={{ background: '#17171A', border: '1px solid #2A2A2F' }} formatter={(value) => [`${value} kg`, '推定1RM']} /><Line dataKey="value" stroke="var(--color-accent)" dot={false} /></LineChart></ResponsiveContainer></div>}
        </div>
      })}
      {member.bodyweight != null && <div className="flex justify-between text-sm"><span>体重</span><strong>{kg(member.bodyweight)}</strong></div>}
      {canAct && <div className="flex gap-2 border-t border-border pt-2">
        <button type="button" onClick={() => go('report')} className="min-h-14 flex-1 text-sm text-muted">通報する</button>
        <button type="button" onClick={() => go('block')} className="min-h-14 flex-1 text-sm text-muted">ブロックする</button>
      </div>}
    </section>
  </BottomSheet>
  {pickingSong && <SongPicker onClose={() => setPickingSong(false)} onSelect={(song) => {
    setPickingSong(false)
    saveFavoriteSong(song).then(() => onSongChange?.(song)).catch((e: unknown) => setSongError(communityMessage(e)))
  }} />}
  </>
}
