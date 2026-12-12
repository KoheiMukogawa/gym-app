import { useEffect, useState } from 'react'
import { useSession } from '../auth/SessionProvider'
import { supabase } from '../../lib/supabase'
import { Spinner } from '../../components/ui/Spinner'
import { communityMessage, profile, saveDotsSettings, type DotsFormula } from '../community/queries'
import { AvatarPicker } from './Avatar'
import { isPhoto, removePhoto, uploadPhoto } from './photo'
import { PhotoCropper } from './PhotoCropper'
import { BottomSheet } from '../../components/ui/BottomSheet'
import dialImage from './assets/input-dial.webp'
import listImage from './assets/input-list.webp'
import { toMessage } from '../../lib/errors'
import { Link } from 'react-router-dom'
import { useLogInputMode } from '../workout-log/inputMode'
import { PageHeader } from '../../components/PageHeader'
import { BlockedUsers } from '../safety/BlockedUsers'
import { SongPicker } from '../music/SongPicker'
import { artworkAt, saveFavoriteSong, type FavoriteSong } from '../music/songs'
export function ProfilePage() {
  const { userId,profile:account,refreshProfile }=useSession()
  const inputMode=useLogInputMode(userId)
  const [name,setName]=useState(''),[icon,setIcon]=useState('initials'),[bio,setBio]=useState(''),[publicRank,setPublicRank]=useState(false)
  // 最後に保存した（読み込んだ）名前・ひとこと・全体ランキング。変更があるかの比較に使う
  const [base,setBase]=useState({name:'',bio:'',publicRank:false})
  const [dotsOptIn,setDotsOptIn]=useState(false),[dotsFormula,setDotsFormula]=useState<DotsFormula|null>(null)
  // Last values stored on the server: an unchanged DOTS choice is not resent with every profile save.
  const [storedDots,setStoredDots]=useState<{optIn:boolean;formula:DotsFormula|null}>({optIn:false,formula:null})
  // 保存前に選んだ写真（縮めた画像と見本のURL）と、サーバーに保存済みのアイコン（古い写真を消すため）
  const [cropFile,setCropFile]=useState<File|null>(null)
  const [photo,setPhoto]=useState<{blob:Blob;url:string}|null>(null),[savedIcon,setSavedIcon]=useState('initials')
  useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo.url)},[photo])
  const [song,setSong]=useState<FavoriteSong|null>(null),[pickingSong,setPickingSong]=useState(false),[modeHelp,setModeHelp]=useState(false),[songBusy,setSongBusy]=useState(false),[songError,setSongError]=useState<string|null>(null)
  async function changeSong(next:FavoriteSong|null){if(songBusy)return;setSongBusy(true);setSongError(null);try{await saveFavoriteSong(next);setSong(next)}catch(e){setSongError(communityMessage(e))}finally{setSongBusy(false)}}
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[saved,setSaved]=useState(false),[attempt,setAttempt]=useState(0)
  useEffect(()=>{let active=true;setLoading(true);setError(null);if(userId)profile(userId).then(p=>{if(active){const n=p?.display_name??account?.display_name??'';setName(n);setIcon(p?.icon??'initials');setSavedIcon(p?.icon??'initials');setBio(p?.bio??'');setPublicRank(p?.global_ranking??false);setBase({name:n,bio:p?.bio??'',publicRank:p?.global_ranking??false});setDotsOptIn(p?.dots_opt_in??false);setDotsFormula(p?.dots_formula??null);setStoredDots({optIn:p?.dots_opt_in??false,formula:p?.dots_formula??null});setSong(p&&p.song_id&&p.song_title&&p.song_artist&&p.song_artwork?{id:p.song_id,title:p.song_title,artist:p.song_artist,artwork:p.song_artwork}:null)}}).catch(e=>{if(active)setError(communityMessage(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[userId,attempt])
  const dirty=name!==base.name||bio!==base.bio||publicRank!==base.publicRank||icon!==savedIcon||photo!==null||dotsOptIn!==storedDots.optIn||dotsFormula!==storedDots.formula
  useUnsavedGuard(dirty)
  if(loading)return <Spinner/>
  const needsFormula=dotsOptIn&&!storedDots.formula
  const formulaMissing=dotsOptIn&&!dotsFormula
  const card='space-y-4 rounded-2xl border border-border bg-surface p-4'
  const label='px-1 text-xs font-semibold text-muted'
  const input='mt-1 min-h-12 w-full rounded-xl border border-border bg-bg px-4 text-base text-fg'
  return <section className="space-y-4 p-4"><PageHeader title="プロフィール" action={<button type="submit" form="profile-form" aria-label="プロフィールを保存" disabled={busy||!dirty||!name.trim()||formulaMissing} className="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-white active:brightness-90 disabled:opacity-40">{busy?'保存中…':'保存'}</button>} />
    {error&&<div><p role="alert" className="text-sm text-accent">{error}</p><button className="min-h-14 text-sm" onClick={()=>setAttempt(n=>n+1)}>再読み込み</button></div>}
    {saved&&!dirty&&<p role="status" className="text-sm">保存しました</p>}
    <form id="profile-form" className="space-y-4" onSubmit={async e=>{e.preventDefault();if(busy||!userId)return;setBusy(true);setError(null);setSaved(false);let uploaded:string|null=null;try{
      // 写真は保存のときに上げる。プロフィールの保存に失敗したら、上げた写真は消す
      let nextIcon=icon
      if(photo){try{uploaded=await uploadPhoto(userId,photo.blob)}catch(err){throw new Error(`写真を保存できませんでした。${toMessage(err)}`,{cause:err})}nextIcon=uploaded}
      const {error:err}=await supabase.rpc('save_glog_profile',{p_name:name.trim(),p_icon:nextIcon,p_bio:bio.trim(),p_global:publicRank});if(err)throw err;uploaded=null
      if(isPhoto(savedIcon)&&savedIcon!==nextIcon)void removePhoto(savedIcon).catch(()=>undefined)
      setSavedIcon(nextIcon);setIcon(nextIcon);setPhoto(null);setName(name.trim());setBio(bio.trim());setBase({name:name.trim(),bio:bio.trim(),publicRank});if(dotsOptIn!==storedDots.optIn||dotsFormula!==storedDots.formula){await saveDotsSettings(dotsOptIn,dotsFormula);setStoredDots({optIn:dotsOptIn,formula:dotsFormula})}await refreshProfile();window.dispatchEvent(new Event('glog-profile-updated'));setSaved(true)}catch(e){if(uploaded)void removePhoto(uploaded).catch(()=>undefined);setError(e instanceof Error&&e.message.startsWith('写真を')?e.message:communityMessage(e))}finally{setBusy(false)}}}>
      <section aria-label="プロフィール設定" className={card}>
        <AvatarPicker value={icon} name={name} onChange={v=>{setIcon(v);setPhoto(null);setSaved(false)}} disabled={busy}
          photoPreview={photo?.url??null}
          onPickPhoto={file=>{setError(null);setCropFile(file)}}/>
        {/* 選んだ写真のどこをアイコンにするかを決めてもらう */}
        {cropFile&&<PhotoCropper file={cropFile} onCancel={()=>setCropFile(null)} onDone={blob=>{setPhoto({blob,url:URL.createObjectURL(blob)});setCropFile(null);setSaved(false)}}/>}
        {(photo||isPhoto(icon))&&<p className="-mt-2 text-xs text-muted">写真は正方形に切り抜き、撮影場所などの情報を消して保存します。</p>}
        <label className="block text-sm text-muted">名前<input required maxLength={30} value={name} disabled={busy} onChange={e=>{setName(e.target.value);setSaved(false)}} className={input}/></label>
        <label className="block text-sm text-muted">ひとこと<input maxLength={100} value={bio} disabled={busy} onChange={e=>{setBio(e.target.value);setSaved(false)}} className={input}/></label>
      </section>
      <section aria-label="ランキング" className="space-y-1.5"><h2 className={label}>ランキング</h2>
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface px-4">
          <Toggle label="全体ランキング" description="BIG3の記録で参加" checked={publicRank} disabled={busy} onChange={v=>{setPublicRank(v);setSaved(false)}}/>
          <Toggle label="DOTSランキング" description="体重を使った強さで比較" checked={dotsOptIn} disabled={busy} onChange={v=>{setDotsOptIn(v);setSaved(false)}}/>
          {needsFormula&&<fieldset disabled={busy} className="flex min-h-14 items-center justify-between gap-3 py-2"><legend className="sr-only">DOTSの係数</legend><span className="text-sm text-muted">DOTSの係数</span>
            <Segmented name="dots-formula" value={dotsFormula} options={[['male','男性用'],['female','女性用']]} onChange={v=>{setDotsFormula(v);setSaved(false)}}/></fieldset>}
        </div>
        <p className="px-1 text-xs leading-relaxed text-muted">参加中は名前・アイコン・BIG3をログイン中の利用者に公開します。DOTSはスコアから体重を推定できる場合があります。</p>
      </section>
    </form>
    <section aria-labelledby="favorite-song-heading" className="space-y-1.5"><h2 id="favorite-song-heading" className={label}>お気に入りのジムソング</h2>
      <div className="rounded-2xl border border-border bg-surface px-4">
        {song?<div className="flex min-h-16 items-center gap-3"><img src={artworkAt(song.artwork,200)} alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-lg bg-border"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{song.title}</p><p className="truncate text-xs text-muted">{song.artist}</p></div>
          <button type="button" disabled={songBusy} onClick={()=>{setSongError(null);setPickingSong(true)}} aria-label="ジムソングを変更" className="min-h-11 px-2 text-sm text-accent disabled:opacity-50">変更</button>
          <button type="button" disabled={songBusy} onClick={()=>void changeSong(null)} aria-label="外す" className="min-h-11 px-2 text-sm text-muted disabled:opacity-50">外す</button></div>
        :<button type="button" disabled={songBusy} onClick={()=>{setSongError(null);setPickingSong(true)}} aria-label="ジムソングを選ぶ" className="flex min-h-14 w-full items-center justify-between text-left text-sm disabled:opacity-50"><span>ジムソングを選ぶ<span className="block text-xs text-muted">ランキングに参加していると、ほかの利用者にも表示されます</span></span><span aria-hidden="true" className="text-lg text-muted">＋</span></button>}
      </div>
      {songError&&<p role="alert" className="text-sm text-accent">{songError}</p>}
      {pickingSong&&<SongPicker onClose={()=>setPickingSong(false)} onSelect={next=>{setPickingSong(false);void changeSong(next)}}/>}
    </section>
    <section aria-labelledby="log-input-mode-heading" className="space-y-1.5"><div className="flex items-center"><h2 id="log-input-mode-heading" className={label}>記録の入れ方（この端末のみ）</h2>
      <button type="button" aria-label="ダイヤルと一覧の違い" onClick={()=>setModeHelp(true)} className="flex h-11 w-11 items-center justify-center"><span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full border border-muted text-xs font-semibold text-muted">?</span></button></div>
      <div className="space-y-2 rounded-2xl border border-border bg-surface p-3">
        <Segmented name="log-input-mode" value={inputMode.mode} options={[['dial','ダイヤル'],['list','一覧']]} onChange={inputMode.setMode} full/>
        <p className="px-1 text-xs text-muted">{inputMode.mode==='dial'?'1セットずつダイヤルで合わせて「セット完了」':'セットを表に並べて、重量と回数を数字で打つ'}</p>
      </div>
    </section>
    {modeHelp&&<BottomSheet title="ダイヤルと一覧の違い" closeLabel="閉じる" onDismiss={()=>setModeHelp(false)}>
      <div className="space-y-3 pb-2">
        <div className="grid grid-cols-2 gap-3">
          {([['dial','ダイヤル',dialImage,'回して合わせる','1セットずつ「セット完了」'],['list','一覧',listImage,'表に数字を打つ','まとめて入れられる']] as const).map(([value,name,src,line1,line2])=><figure key={value} className={`overflow-hidden rounded-xl border-2 ${inputMode.mode===value?'border-accent':'border-border'}`}>
            <img src={src} alt={`${name}の記録画面`} width={560} height={594} className="block aspect-[14/15] w-full object-cover object-top"/>
            <figcaption className="p-2.5 text-center"><span className="block text-sm font-semibold">{name}</span><span className="block text-xs text-muted">{line1}</span><span className="block text-xs text-muted">{line2}</span></figcaption>
          </figure>)}
        </div>
        <p className="text-center text-xs text-muted">いつでも切り替えられます。記録したデータは変わりません。</p>
      </div></BottomSheet>}
    <BlockedUsers />
    <Link to="/account/delete" className="flex min-h-14 items-center justify-center text-sm text-muted">退会する</Link>
  </section>
}

/** 行の右に置くスイッチ。見た目だけ作り、操作は中のチェックボックスで受ける。 */
function Toggle({ label, description, checked, disabled, onChange }: { label: string; description: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex min-h-14 items-center justify-between gap-3 py-2">
    <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{description}</span></span>
    <input aria-label={`${label}に参加する`} type="checkbox" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)} className="peer sr-only"/>
    <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full bg-border transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-disabled:opacity-50"/>
  </label>
}

/** 2〜3個から1つ選ぶ小さな切り替え。中身はラジオボタン。 */
function Segmented<T extends string>({ name, value, options, onChange, full = false }: { name: string; value: T | null; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; full?: boolean }) {
  return <div className={`flex rounded-xl bg-bg p-1 ${full ? 'w-full' : ''}`}>{options.map(([v, text]) => <label key={v} className={`flex min-h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold ${full ? 'flex-1' : ''} ${value === v ? 'bg-accent text-white' : 'text-muted'} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent`}>
    <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} className="sr-only"/>{text}</label>)}</div>
}

/**
 * 保存していない変更があるとき、ページを離れる前に確認する。
 * 再読み込み・タブを閉じるときはブラウザーの確認、アプリ内のリンク（下のタブ・ロゴ・メニューなど）は
 * クリックを捕まえて確認する（この画面のルーターは画面遷移を止める仕組みを持たないため）。
 */
function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    const guardLink = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!link || link.getAttribute('target') === '_blank') return
      const url = new URL((link as HTMLAnchorElement).href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      if (!window.confirm('保存していない変更があります。保存せずに移動しますか？')) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', guardLink, true)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', guardLink, true) }
  }, [dirty])
}
