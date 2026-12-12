import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PrivacyPage, SupportPage, TermsPage } from './LegalPages'

const renderIn = (page: React.ReactNode) => render(<MemoryRouter>{page}</MemoryRouter>)

describe('legal pages', () => {
  it('shows the privacy policy with its sections, table and contact', () => {
    renderIn(<PrivacyPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'プライバシーポリシー' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '5. 外部サービスの利用' })).toBeInTheDocument()
    expect(screen.getByText('アカウントの情報', { selector: 'strong' })).toBeInTheDocument()
    const services = screen.getAllByRole('table')[1]
    expect(within(services).getByRole('columnheader', { name: '情報の保存場所' })).toBeInTheDocument()
    expect(within(services).getByRole('cell', { name: '日本（東京リージョン）' })).toBeInTheDocument()
    expect(screen.getAllByText(/glog\.app\.help@gmail\.com/).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'BARBELL CLUB トップへ' })).toHaveAttribute('href', '/')
    expect(screen.getByText(/ご意見・不具合の報告: 送った内容と、送信時のブラウザの情報/)).toBeInTheDocument()
    expect(screen.getByText(/送ったご意見、投票で選んだ選択肢は、ほかの利用者には表示されません/)).toBeInTheDocument()
    expect(screen.getByText(/投票: 選んだ選択肢と投票した日時/)).toBeInTheDocument()
    expect(screen.getByText('改定日: 2026年12月13日')).toBeInTheDocument()
    expect(screen.getByText(/新しい機能のお知らせを確認した日時/)).toBeInTheDocument()
    expect(screen.getByText('本サービスの改善のため、運営者は、記録した人数やセット数、継続して記録している人の割合、新規登録のきっかけごとの人数などの集計値を確認します。')).toBeInTheDocument()
  })

  it('shows the support page with the contact and common questions', () => {
    renderIn(<SupportPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'サポート' })).toBeInTheDocument()
    expect(screen.getByText(/glog\.app\.help@gmail\.com/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'アカウントを削除したい' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '不適切な名前や画像を見つけた' })).toBeInTheDocument()
  })

  it('shows the terms with numbered rules', () => {
    renderIn(<TermsPage />)
    expect(screen.getByRole('heading', { level: 1, name: '利用規約' })).toBeInTheDocument()
    expect(screen.getByText('法令または公序良俗に反する行為').closest('ol')).not.toBeNull()
    expect(screen.getByText(/京都地方裁判所/)).toBeInTheDocument()
  })
})
