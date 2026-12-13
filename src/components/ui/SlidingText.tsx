import { useEffect, useRef, useState } from 'react'

/**
 * 1行の文字を、決めた幅の中に収める。収まらないときだけ、端まで少しずつ左へ動いて戻る。
 * 動きを減らす設定の人には動かさず、「…」で省く。
 */
export function SlidingText({ children, className = '' }: { children: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  const [overflow, setOverflow] = useState(0)

  useEffect(() => {
    const measure = () => {
      if (!box.current || !text.current) return
      setOverflow(Math.max(0, Math.ceil(text.current.scrollWidth - box.current.clientWidth)))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    if (box.current) observer.observe(box.current)
    return () => observer.disconnect()
  }, [children])

  return <span ref={box} className={`sliding-text block min-w-0 overflow-hidden whitespace-nowrap ${overflow > 0 ? 'is-sliding' : ''} ${className}`}>
    <span ref={text} className="inline-block"
      style={overflow > 0 ? { '--slide-distance': `-${overflow}px`, '--slide-duration': `${Math.max(4, overflow / 25 + 3)}s` } as React.CSSProperties : undefined}>{children}</span>
  </span>
}
