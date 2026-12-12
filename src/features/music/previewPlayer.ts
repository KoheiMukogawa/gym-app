import { useSyncExternalStore } from 'react'

export type PreviewState = { id: number; status: 'playing' | 'error' } | null

// 同時に鳴るのは1曲だけ。画面のどこから押しても、この1つのプレーヤーを使う
let audio: HTMLAudioElement | null = null
let state: PreviewState = null
const listeners = new Set<() => void>()
function set(next: PreviewState) { state = next; for (const l of listeners) l() }

export function stopPreview() {
  const current = audio
  audio = null
  current?.pause()
  if (state) set(null)
}

/**
 * プレビューを鳴らす。iPhoneは押した操作の中で再生を始めないと鳴らないので、URLは先に取っておき、ここでは待たずに再生する。
 * 同じ曲をもう一度押すと止める。
 */
export function togglePreview(id: number, url: string) {
  if (state?.id === id && state.status === 'playing') { stopPreview(); return }
  stopPreview()
  const player = new Audio(url)
  audio = player
  player.onended = () => { if (audio === player) stopPreview() }
  player.onerror = () => { if (audio === player) { audio = null; set({ id, status: 'error' }) } }
  set({ id, status: 'playing' })
  player.play().catch(() => { if (audio === player) { audio = null; set({ id, status: 'error' }) } })
}

export function usePreviewState(): PreviewState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => state, () => null)
}

// アプリが裏に回ったら止める
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stopPreview() })
  window.addEventListener('pagehide', stopPreview)
}
