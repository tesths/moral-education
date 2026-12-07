import { describe, expect, it } from 'vitest'
import { isValidScore, parseScore, scoreError, SCORE_MAX } from '../../server/utils/score'

describe('score validation', () => {
  it('parses finite numeric values only', () => {
    expect(parseScore(null)).toBeNull()
    expect(parseScore(undefined)).toBeNull()
    expect(parseScore('')).toBeNull()
    expect(parseScore('1.5')).toBe(1.5)
    expect(parseScore(2)).toBe(2)
    expect(parseScore('abc')).toBeNull()
    expect(parseScore(Number.NaN)).toBeNull()
    expect(parseScore(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('accepts positive values up to the configured maximum', () => {
    expect(isValidScore(0.1)).toBe(true)
    expect(isValidScore(SCORE_MAX)).toBe(true)
    expect(isValidScore(0)).toBe(false)
    expect(isValidScore(-1)).toBe(false)
    expect(isValidScore(SCORE_MAX + 1)).toBe(false)
  })

  it('returns the appropriate validation message', () => {
    expect(scoreError(null)).toBeNull()
    expect(scoreError(null, { required: true })).toBe('分值不能为空')
    expect(scoreError(0)).toBe('分值必须大于 0')
    expect(scoreError(-1)).toBe('分值必须大于 0')
    expect(scoreError(SCORE_MAX + 1)).toBe(`分值最多 ${SCORE_MAX} 分`)
    expect(scoreError('abc')).toBeNull()
    expect(scoreError('abc', { required: true })).toBe('分值不能为空')
    expect(scoreError(1.5)).toBeNull()
  })
})
