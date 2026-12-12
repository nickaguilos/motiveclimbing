import { describe, expect, it } from 'vitest'
import { countResults, initialData, isResultAllowed, resultOptionsForRound } from './model'
import { resultsCsv } from './csv'

describe('event setup', () => {
  it('includes the sample competitor and qualification round', () => {
    expect(initialData.participants.find((item) => item.number === '024')?.name).toBe('Juan Dela Cruz')
    expect(initialData.rounds.find((round) => round.id === 'adult-qualification')?.name).toBe('Qualification')
  })
  it('keeps adult, kids, and finals problem sets separate', () => {
    expect(initialData.problems.filter((problem) => problem.roundId === 'adult-qualification')).toHaveLength(30)
    expect(initialData.problems.filter((problem) => problem.roundId === 'kids')).toHaveLength(6)
    expect(initialData.problems.filter((problem) => problem.roundId === 'finals')).toHaveLength(3)
  })

  it('shows 10 routes on A, 11 on B, and 9 on C while retaining the moved route ID', () => {
    const qualification = initialData.problems.filter((problem) => problem.roundId === 'adult-qualification')
    expect(qualification.filter((problem) => problem.wall === 'A').map((problem) => problem.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(qualification.filter((problem) => problem.wall === 'B').map((problem) => problem.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(qualification.filter((problem) => problem.wall === 'C').map((problem) => problem.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(qualification.find((problem) => problem.id === 'adult-C-10')).toMatchObject({ wall: 'B', number: 11 })
  })

  it('counts recorded results without organizer review and never infers a rank', () => {
    const ids = initialData.problems.filter((problem) => problem.roundId === 'adult-qualification').map((problem) => problem.id)
    expect(countResults(initialData.scores, 'p-024', ids, 'adult-qualification')).toEqual({ tops: 1, zones: 0, recorded: 2, pending: 0 })
    const rejected = initialData.scores.map((score) => score.problemId === 'adult-A-1' ? { ...score, status: 'rejected' as const } : score)
    expect(countResults(rejected, 'p-024', ids, 'adult-qualification').tops).toBe(0)
  })

  it('exports score status and round for review', () => {
    const csv = resultsCsv(initialData)
    expect(csv).toContain('"competitor_number","participant"')
    expect(csv).toContain('"adult-qualification","A","2","no-send","1","recorded"')
  })

  it('includes organizer Finals scores and tie breaker attempts in the export', () => {
	const data = structuredClone(initialData)
	data.finalsMarks = [{ competitorId: 'p-024', problemId: 'finals-1', result: 'top', topTries: 3, zoneTries: 2 }]
	const csv = resultsCsv(data)
	expect(csv).toContain('"source","top_tries","zone_tries"')
	expect(csv).toContain('"finals","Finals","1","top","","recorded","","organizer Finals","3","2"')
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
