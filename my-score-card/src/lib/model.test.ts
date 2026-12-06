import { describe, expect, it } from 'vitest'
import { countResults, DEMO_COMPETITOR_ID, initialData, isResultAllowed, resultOptionsForRound } from './model'
import { resultsCsv } from './csv'

describe('event setup', () => {
  it('uses a fixed demo climber and the shorter qualification label', () => {
    expect(initialData.participants.find((item) => item.id === DEMO_COMPETITOR_ID)?.name).toBe('Juan Dela Cruz')
    expect(initialData.rounds.find((round) => round.id === 'adult-qualification')?.name).toBe('Qualification')
  })
  it('keeps adult, kids, and finals problem sets separate', () => {
    expect(initialData.problems.filter((problem) => problem.roundId === 'adult-qualification')).toHaveLength(30)
    expect(initialData.problems.filter((problem) => problem.roundId === 'kids')).toHaveLength(6)
    expect(initialData.problems.filter((problem) => problem.roundId === 'finals')).toHaveLength(3)
  })

  it('counts only verified results and never infers a rank', () => {
    const ids = initialData.problems.filter((problem) => problem.roundId === 'adult-qualification').map((problem) => problem.id)
    expect(countResults(initialData.scores, 'p-024', ids, 'adult-qualification')).toEqual({ tops: 1, zones: 0, recorded: 1, pending: 1 })
  })

  it('exports score status and round for review', () => {
    const csv = resultsCsv(initialData)
    expect(csv).toContain('"competitor_number","participant"')
    expect(csv).toContain('"adult-qualification","A","2","no-send","1","pending"')
  })

  it('does not allow zones in adult qualification', () => {
    expect(resultOptionsForRound('adult-qualification')).toEqual(['top', 'no-send'])
    expect(isResultAllowed('adult-qualification', 'zone')).toBe(false)
    expect(isResultAllowed('finals', 'zone')).toBe(true)
    const ids = initialData.problems.filter((problem) => problem.roundId === 'adult-qualification').map((problem) => problem.id)
    const legacy = [{ ...initialData.scores[0], result: 'zone' as const }]
    expect(countResults(legacy, 'p-024', ids, 'adult-qualification').recorded).toBe(0)
  })

  it('escapes names that could be treated as spreadsheet formulas', () => {
    const data = structuredClone(initialData)
    data.participants[0].name = '=HYPERLINK("https://example.test")'
    expect(resultsCsv(data)).toContain('"\'=HYPERLINK(""https://example.test"")"')
  })
})
