import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('hiển thị trang chủ bằng tiếng Việt', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'CRM NetViet' })).toBeInTheDocument()
    expect(screen.getByText('Hệ thống đang được xây dựng.')).toBeInTheDocument()
  })
})
