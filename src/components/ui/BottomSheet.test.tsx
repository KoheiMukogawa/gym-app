import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BottomSheet } from './BottomSheet'

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

describe('BottomSheet focus', () => {
  it('puts the focus on the sheet, not on the close button, so no ring appears when it opens', () => {
    render(<BottomSheet title="見出し" onDismiss={vi.fn()}><p>中身</p></BottomSheet>)
    expect(screen.getByRole('button', { name: '入力を閉じる', hidden: true })).not.toHaveFocus()
    expect(document.activeElement?.tagName).toBe('DIALOG')
  })
})
