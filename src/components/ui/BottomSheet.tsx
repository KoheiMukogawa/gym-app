import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'

type Props = {
  /** 見出し。日付の選択のように、押せる部品を置くこともある */
  title: ReactNode
  description?: string
  children: ReactNode
  onDismiss: () => void
  dismissible?: boolean
  initialFocusRef?: RefObject<HTMLElement | null>
  /** 右上の×の読み上げ名。入力のないお知らせなどでは「閉じる」 */
  closeLabel?: string
  /** 見出しに操作の部品を含めるときの、シートの読み上げ名（指定すると見出しは読み上げ名に使わない） */
  label?: string
  /** 見出しが複数行（アイコンと名前・ひとことなど）のとき、×を上の行（高さ64pxのアイコン）の中心にそろえ、右へ寄せて下の数字の単位（kg）の上に置く */
  closeAtTopRow?: boolean
}

/** The native modal dialog traps focus and keeps the underlying page inert. */
export function BottomSheet({ title, description, children, onDismiss, dismissible = true, initialFocusRef, closeLabel = '入力を閉じる', label, closeAtTopRow = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const pointerStartedOutside = useRef(false)

  useEffect(() => {
    const element = dialog.current!
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    // 開いた直後に右上の×へ焦点が移って赤い枠が出ないよう、入力欄の指定が無いときはシート自身に焦点を置く（Tabキーで動けば×の枠は出る）
    if (initialFocusRef?.current) initialFocusRef.current.focus({ preventScroll: true })
    else element.focus({ preventScroll: true })

    // iOS keeps the layout viewport behind the keyboard. Anchor the sheet to
    // the visible viewport, and leave its actions above the keyboard.
    const viewport = window.visualViewport
    const resize = () => {
      const height = viewport?.height ?? window.innerHeight
      const inset = Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0))
      element.style.setProperty('--sheet-keyboard-inset', `${inset}px`)
      element.style.setProperty('--sheet-visible-height', `${Math.max(0, height - 16)}px`)
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    window.addEventListener('resize', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
      window.removeEventListener('resize', resize)
      element.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [initialFocusRef])

  function outside(x: number, y: number) {
    const box = dialog.current!.getBoundingClientRect()
    return x < box.left || x > box.right || y < box.top || y > box.bottom
  }

  return <dialog ref={dialog} tabIndex={-1} className="bottom-sheet" aria-modal="true" aria-label={label} aria-labelledby={label ? undefined : titleId}
    aria-describedby={description ? descriptionId : undefined}
    onCancel={(event) => { event.preventDefault(); if (dismissible) onDismiss() }}
    onPointerDown={(event) => { pointerStartedOutside.current = event.target === event.currentTarget && outside(event.clientX, event.clientY) }}
    // iPhoneのSafariは、押せる部品でない所（暗い背景）ではclickを出さないことがあるので、指を離したときにも閉じる
    onPointerUp={(event) => {
      if (dismissible && pointerStartedOutside.current && event.target === event.currentTarget && outside(event.clientX, event.clientY)) { pointerStartedOutside.current = false; onDismiss() }
    }}
    onClick={(event) => {
      if (dismissible && pointerStartedOutside.current && event.target === event.currentTarget && outside(event.clientX, event.clientY)) { pointerStartedOutside.current = false; onDismiss() }
    }}>
    <header className={`flex shrink-0 justify-between gap-3 px-5 py-3 ${closeAtTopRow ? 'items-start' : 'items-center'}`}>
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        {description && <p id={descriptionId} className="mt-1 text-sm text-muted tabular-nums">{description}</p>}
      </div>
      <button type="button" aria-label={closeLabel} disabled={!dismissible} onClick={onDismiss}
        className={`flex min-h-14 min-w-14 shrink-0 items-center justify-center rounded-full text-muted active:bg-border disabled:opacity-40 ${closeAtTopRow ? 'mt-1 -mr-3.5' : ''}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="m6 6 12 12M6 18 18 6" />
        </svg>
      </button>
    </header>
    {children}
  </dialog>
}
