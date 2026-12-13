import { Avatar, AvatarPicker } from '../profile/Avatar'
import { useEffect, useRef, useState } from 'react'
import { useSession } from '../auth/SessionProvider'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { PageHeader } from '../../components/PageHeader'
import { GlobalRanking } from './GlobalRanking'
import { AddSongHint, SongLine } from '../music/SongLine'
import { IS_DEMO } from '../../lib/demoMode'
import { communityMessage, formatMetric, listCommunities, manage, profile, ranking, rankMembers, saveProfile, type Community, type CommunityProfile, type Member, type RankLift, type RankMetric } from './queries'
import { DotsNotice, LiftFilter, MetricTabs } from './RankingParts'
import { RankingParticipation } from './RankingParticipation'
import { MemberDetail } from './MemberDetail'

const field = 'min-h-14 w-full rounded-xl border border-border bg-bg px-3 text-fg'
const GLOBAL = 'global'

export function CommunityPanel() {
  const { userId } = useSession()
  const [groups, setGroups] = useState<Community[]>([])
  const [selected, setSelected] = useState(GLOBAL)
  const [members, setMembers] = useState<Member[]>([])
  const [person, setPerson] = useState<string | null>(null)
  const [mine, setMine] = useState<CommunityProfile | null>(null)
  const [draft, setDraft] = useState<CommunityProfile | null>(null)
  const [mode, setMode] = useState<RankMetric>('total')
  const [lift, setLift] = useState<RankLift | null>(null)
  const [form, setForm] = useState<'create' | 'join' | null>(null)
  const [value, setValue] = useState('')
  const requestId = useRef(crypto.randomUUID())
  const [loading, setLoading] = useState(true)
  const [rankLoading, setRankLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [rankError, setRankError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [rankAttempt, setRankAttempt] = useState(0)
  const [confirm, setConfirm] = useState<'leave' | 'delete' | 'rotate' | null>(null)
  const [managing, setManaging] = useState(false)
  const [pickingScope, setPickingScope] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    if (!userId) return
    let active = true
    setLoading(true); setLoadError(null)
    Promise.all([listCommunities(), profile(userId)]).then(([g, p]) => {
      if (!active) return
      setGroups(g); setMine(p); setSelected((id) => g.some((c) => c.id === id) ? id : GLOBAL)
    }).catch((e) => { if (active) setLoadError(communityMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userId, attempt])
  useEffect(() => {
    setMembers([]); setPerson(null); setRankError(null)
    if (selected === GLOBAL) return
    let active = true
    setRankLoading(true)
    ranking(selected).then((data) => { if (active) setMembers(data) })
      .catch((e) => { if (active) setRankError(communityMessage(e)) }).finally(() => { if (active) setRankLoading(false) })
    return () => { active = false }
  }, [selected, rankAttempt])
  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try { await action() } catch (e) { setError(communityMessage(e)) }
    finally { lock.current = false; setBusy(false) }
  }
  const group = groups.find((g) => g.id === selected)
  const detail = members.find((m) => m.user_id === person)
  const rows = rankMembers(members, mode, lift)
  if (loading) return <><PageHeader title="ランキング" /><Spinner /></>
  if (loadError) return <><PageHeader title="ランキング" /><div className="space-y-3"><p role="alert">コミュニティを読み込めませんでした。{loadError}</p><Button onClick={() => setAttempt((n) => n + 1)}>再試行</Button></div></>
  const scopes = [{ id: GLOBAL, name: '全体' }, ...groups]
  const scopeName = scopes.find((g) => g.id === selected)?.name ?? '全体'
  return <>
    <PageHeader title="ランキング" action={<div className="relative" onKeyDown={(e) => { if (e.key === 'Escape') setPickingScope(false) }}>
      <button type="button" aria-haspopup="true" aria-expanded={pickingScope} aria-label={`ランキングの範囲：${scopeName}`} disabled={busy} onClick={() => setPickingScope((v) => !v)}
        className="flex min-h-11 max-w-44 items-center gap-1.5 rounded-full border border-border px-4 text-sm active:bg-surface disabled:opacity-40">
        <span className="min-w-0 truncate">{scopeName}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${pickingScope ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {pickingScope && <>
        <div aria-hidden="true" className="fixed inset-0 z-10" onClick={() => setPickingScope(false)} />
        <div role="group" aria-label="ランキングの範囲" className="absolute right-0 top-full z-20 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-lg">
          {scopes.map((g) => <button key={g.id} type="button" aria-pressed={!managing && selected === g.id}
            className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm active:bg-border"
            onClick={() => { setSelected(g.id); setManaging(false); setConfirm(null); setError(null); setPickingScope(false) }}>
            <span className="min-w-0 truncate">{g.name}</span>
            {!managing && selected === g.id && <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
          </button>)}
          <div className="mt-1 border-t border-border pt-1">
            <button type="button" aria-label="コミュニティに参加・作成" className="flex min-h-11 w-full items-center px-3 text-left text-sm text-muted active:bg-border"
              onClick={() => { setManaging(true); setError(null); setPickingScope(false) }}>＋ コミュニティを作る・参加する</button>
          </div>
        </div>
      </>}
    </div>} />
  <section className="space-y-3" aria-label="ランキング">
    {error && <p role="alert" className="text-sm text-accent">{error}</p>}
    {managing && <div className="space-y-4 rounded-xl border border-border p-3">
    {draft ? <form className="space-y-3 rounded-2xl border border-border p-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await saveProfile(draft); window.dispatchEvent(new Event('glog-profile-updated')); setMine(draft); setDraft(null); setRankAttempt((n) => n + 1) }) }}>
      <h2 className="font-semibold">プロフィール</h2>
      <label className="block text-sm">表示名<input className={field} required maxLength={30} value={draft.display_name} onChange={(e) => setDraft({ ...draft, display_name: e.target.value })} disabled={busy} /></label>
      <AvatarPicker value={draft.icon} name={draft.display_name} onChange={(icon)=>setDraft({...draft,icon})} disabled={busy}/>
      <label className="block text-sm">ひとこと<input className={field} maxLength={100} value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} disabled={busy} /></label>
      <Button disabled={busy || !draft.display_name.trim()} type="submit">{busy ? '保存中…' : 'プロフィールを保存'}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { setDraft(null); setError(null) }}>キャンセル</Button>
    </form> : <button className="flex min-h-14 w-full items-center justify-between rounded-xl border border-border px-4 text-sm" onClick={() => { setError(null); setDraft(mine ?? { user_id: userId!, display_name: '', icon: 'initials', bio: '' }) }}>
      <span>{mine ? mine.display_name : 'プロフィールを作る'}</span><span className="text-xs text-muted">編集</span>
    </button>}
    {!mine && <p className="text-sm text-muted">表示名を設定すると、コミュニティを作成・参加できます。</p>}
    <p className="text-xs leading-relaxed text-muted">参加すると、プロフィールとBIG3の数値・推移をメンバーに共有します。全トレーニング履歴は公開されません。</p>
    <div className="flex gap-2">{(['create','join'] as const).map((f) => <button key={f} disabled={!mine || busy} className="min-h-14 flex-1 rounded-xl border border-border text-sm disabled:opacity-40" onClick={() => { requestId.current = crypto.randomUUID(); setForm(f); setValue(''); setError(null) }}>{f === 'create' ? '＋ コミュニティを作る' : '招待コードで参加'}</button>)}</div>
    {form && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { const id = await manage(form, value.trim(), form === 'create' ? requestId.current : null); setSelected(id); setForm(null); setValue(''); setManaging(false); setAttempt((n) => n + 1) }) }}>
      <label className="text-sm">{form === 'create' ? 'コミュニティ名' : '招待コード'}<input className={field} value={value} onChange={(e) => setValue(e.target.value)} required maxLength={form === 'create' ? 40 : 36} disabled={busy} autoCapitalize="none" /></label>
      <Button type="submit" disabled={busy || !value.trim()}>{busy ? '処理中…' : form === 'create' ? '作成する' : '参加する'}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { setForm(null); setError(null) }}>キャンセル</Button>
    </form>}
    <Button type="button" variant="ghost" disabled={busy} onClick={() => { setManaging(false); setForm(null); setError(null) }}>ランキングに戻る</Button>
    </div>}
    {!managing && selected === GLOBAL && <GlobalRanking />}
    {!managing && group && <>
      <MetricTabs value={mode} onChange={metric => { setMode(metric); setPerson(null) }} />
      {mode === 'total' && <LiftFilter value={lift} onChange={setLift} />}
      {rankLoading ? <Spinner /> : rankError ? <div><p role="alert">{rankError}</p><Button variant="ghost" onClick={() => setRankAttempt((n) => n + 1)}>再試行</Button></div> : <RankingParticipation key={selected} mode={mode} onJoined={() => { setRankAttempt(n => n + 1); setAttempt(n => n + 1) }}>{!rows.length ? <p className="min-h-64 py-6 text-center text-sm text-muted">{mode === 'dots' ? 'DOTSの参加者はまだいません' : '参加者はまだいません'}</p> : <div className="divide-y divide-border">{rows.map((m) => <button key={m.user_id} onClick={() => setPerson(m.user_id)} className={`flex min-h-20 w-full items-center gap-3 px-1 text-left ${m.user_id === userId ? 'bg-surface' : ''}`}>
        <span className="w-4 text-sm text-muted">{m.rank ?? '—'}</span><Avatar icon={m.icon} name={m.display_name} size="h-14 w-14"/><span className="min-w-0 flex-1 break-words text-base">{m.display_name}{m.user_id === userId && <span className="ml-2 text-xs text-muted">自分</span>}<SongLine song={m.song} />{m.user_id === userId && !m.song && !IS_DEMO && <AddSongHint />}</span>
        <span className="shrink-0 text-lg font-semibold tabular-nums">{formatMetric(m.value, mode)}</span>
      </button>)}</div>}</RankingParticipation>}
      {detail && <MemberDetail member={detail} onClose={() => setPerson(null)} onSongChange={(song) => setMembers((list) => list.map((m) => m.user_id === userId ? { ...m, song } : m))} onBlocked={(id) => setMembers((list) => list.filter((m) => m.user_id !== id))} showHistory />}
      <div className="space-y-1 border-t border-border pt-3">
        {mode === 'total' && <p className="text-xs text-muted">{lift ? 'その種目の最高推定1RM' : '各種目の最高推定1RMの合計'} · 自己申告の記録</p>}
        {mode === 'growth' && <p className="text-xs text-muted">月初からの自己ベスト合計の増加（日本時間）。月初以前に3種目の記録が必要です。</p>}
        {mode === 'dots' && !rankLoading && !rankError && <DotsNotice me={members.find((m) => m.user_id === userId)} />}
        <p className="text-xs text-muted">— は比較できる記録がまだそろっていない状態です。同じ記録は同順位です。</p>
      </div>
      {group.invite_code && <details className="rounded-xl border border-border p-3"><summary className="flex min-h-14 cursor-pointer items-center text-sm">招待コード</summary><p className="select-all break-all py-3 font-mono text-sm">{group.invite_code}</p><p className="text-xs text-muted">参加してほしい人にこのコードを送ってください。</p><button disabled={busy} className="min-h-14 text-xs text-muted" onClick={() => setConfirm('rotate')}>コードを再発行</button></details>}
      {confirm ? <div className="space-y-2 rounded-xl border border-border p-4"><p className="text-sm">{confirm === 'delete' ? 'コミュニティを削除しますか？全員がランキングを見られなくなります。筋トレ記録は残ります。' : confirm === 'rotate' ? '招待コードを再発行しますか？古いコードは使えなくなります。' : 'コミュニティから退出しますか？プロフィールとBIG3の共有も終了します。'}</p><Button disabled={busy} onClick={() => void run(async () => { await manage(confirm, '', selected); setConfirm(null); setAttempt((n) => n + 1) })}>確定する</Button><Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>キャンセル</Button></div> : <button disabled={busy} className="min-h-14 text-xs text-muted" onClick={() => setConfirm(group.owner_id === userId ? 'delete' : 'leave')}>{group.owner_id === userId ? 'コミュニティを削除' : 'コミュニティから退出'}</button>}
    </>}
  </section>
  </>
}
