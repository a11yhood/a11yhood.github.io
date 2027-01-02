import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { StarRating } from '@/components/StarRating'

describe('StarRating', () => {
  it('should render 5 stars', () => {
    render(<StarRating value={0} onChange={vi.fn()} />)
    
    const stars = screen.getAllByRole('radio')
    expect(stars).toHaveLength(5)
  })

  it('should display current rating', () => {
    render(<StarRating value={3} onChange={vi.fn()} />)
    
    const checkedStar = screen.getByRole('radio', { checked: true })
    expect(checkedStar).toHaveAttribute('aria-label', 'Rate 3 stars')
  })

  it('should call onChange when star is clicked', () => {
    const onChange = vi.fn()
    render(<StarRating value={0} onChange={onChange} />)
    
    const stars = screen.getAllByRole('radio')
    fireEvent.click(stars[2])
    
    expect(onChange).toHaveBeenCalledWith(3)
  })

  it('should remove the rating when clicking the selected star', () => {
    const onChange = vi.fn()
    render(<StarRating value={3} onChange={onChange} />)

    fireEvent.click(screen.getByRole('radio', { name: 'Rate 3 stars' }))

    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('should show read-only state as a single labelled image, not radios', () => {
    render(<StarRating value={3} readonly />)

    expect(screen.getByRole('img', { name: 'Rated 3 out of 5 stars' })).toBeInTheDocument()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('should treat a rating without onChange as read-only', () => {
    render(<StarRating value={4} />)

    expect(screen.getByRole('img', { name: 'Rated 4 out of 5 stars' })).toBeInTheDocument()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('should round fractional read-only ratings to one decimal in the label', () => {
    render(<StarRating value={3.6666} readonly />)

    expect(screen.getByRole('img', { name: 'Rated 3.7 out of 5 stars' })).toBeInTheDocument()
  })

  it('should use singular "star" for a one-star choice', () => {
    render(<StarRating value={0} onChange={vi.fn()} />)

    expect(screen.getByRole('radio', { name: 'Rate 1 star' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Rate 2 stars' })).toBeInTheDocument()
  })

  it('should handle hover state for interactive rating', () => {
    const onChange = vi.fn()
    render(<StarRating value={2} onChange={onChange} />)
    
    const stars = screen.getAllByRole('radio')
    fireEvent.mouseEnter(stars[3])
    
    expect(stars[3]).toHaveAttribute('aria-label', 'Rate 4 stars')
  })

  it('should show rating value when showValue is true', () => {
    render(<StarRating value={3.7} showValue />)
    
    expect(screen.getByText('3.7')).toBeInTheDocument()
  })

  it('should handle zero rating', () => {
    render(<StarRating value={0} readonly />)

    expect(screen.getByRole('img', { name: 'Not yet rated' })).toBeInTheDocument()
  })

  it('should handle keyboard navigation', () => {
    const onChange = vi.fn()
    render(<StarRating value={2} onChange={onChange} />)
    
    const stars = screen.getAllByRole('radio')
    fireEvent.keyDown(stars[3], { key: 'Enter' })
    
    expect(onChange).toHaveBeenCalledWith(4)
  })

  it('should remove the rating with keyboard when activating the selected star', () => {
    const onChange = vi.fn()
    render(<StarRating value={4} onChange={onChange} />)

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Rate 4 stars' }), { key: ' ' })

    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('should show no selected stars after the rating is removed', () => {
    const { rerender } = render(<StarRating value={3} onChange={vi.fn()} />)
    expect(screen.getByRole('radio', { name: 'Rate 3 stars' })).toHaveAttribute('aria-checked', 'true')

    rerender(<StarRating value={0} onChange={vi.fn()} />)

    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
  })
})
