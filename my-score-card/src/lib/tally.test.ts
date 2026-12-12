import { describe, expect, it } from 'vitest'
import { initialData, type Score } from './model'
import { calculateRunningTallies } from './tally'

describe('running point totals', () => {
	it('uses the latest recorded result for each problem and leaves equal totals tied', () => {
		const data = structuredClone(initialData)
		data.participants[1].category = data.participants[0].category
		data.participants[2].category = data.participants[0].category
		data.problems.find((problem) => problem.id === 'adult-A-1')!.points = 100
		data.problems.find((problem) => problem.id === 'adult-A-2')!.points = 200
		data.problems.find((problem) => problem.id === 'adult-B-1')!.points = 100
		data.scores = [
			{ id: 'old', participantId: 'p-024', problemId: 'adult-A-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T01:00:00Z' },
			{ id: 'new', participantId: 'p-024', problemId: 'adult-A-1', result: 'no-send', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:00:00Z' },
			{ id: 'top-2', participantId: 'p-024', problemId: 'adult-A-2', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:01:00Z' },
			{ id: 'peer-top', participantId: 'p-031', problemId: 'adult-A-2', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:02:00Z' },
			{ id: 'third-top', participantId: 'p-042', problemId: 'adult-B-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:03:00Z' },
		]
		const result = calculateRunningTallies(data)
		expect(result.find((item) => item.competitorId === 'p-024')).toMatchObject({ recorded: 2, tops: 1, points: 200, position: 1 })
		expect(result.find((item) => item.competitorId === 'p-031')).toMatchObject({ recorded: 1, tops: 1, points: 200, position: 1 })
		expect(result.find((item) => item.competitorId === 'p-042')).toMatchObject({ recorded: 1, tops: 1, points: 100, position: 3 })
	})

	it('does not score rejected, invalid, or unpriced latest results', () => {
		const data = structuredClone(initialData)
		data.scores = [
			{ id: 'earlier', participantId: 'p-024', problemId: 'adult-A-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T01:00:00Z' },
			{ id: 'rejected', participantId: 'p-024', problemId: 'adult-A-1', result: 'top', attempts: 1, status: 'rejected', updatedAt: '2026-12-12T02:00:00Z' },
			{ id: 'invalid-zone', participantId: 'p-024', problemId: 'adult-A-2', result: 'zone', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:01:00Z' },
			{ id: 'unpriced-top', participantId: 'p-024', problemId: 'adult-A-3', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T02:02:00Z' },
		] satisfies Score[]
		expect(calculateRunningTallies(data).find((item) => item.competitorId === 'p-024')).toMatchObject({ recorded: 1, tops: 1, points: null, missingPoints: 1, position: null })
	})

	it('keeps kids and adult divisions separate and leaves unscored climbers unplaced', () => {
		const data = structuredClone(initialData)
		data.problems.find((problem) => problem.id === 'kids-1')!.points = 100
		data.scores = [{ id: 'kids-top', participantId: 'p-105', problemId: 'kids-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T01:00:00Z' }]
		expect(calculateRunningTallies(data).find((item) => item.competitorId === 'p-105')).toMatchObject({ roundId: 'kids', points: 100, position: 1 })
		expect(calculateRunningTallies(data).find((item) => item.competitorId === 'p-024')).toMatchObject({ recorded: 0, points: 0, position: null })
	})

	it('ranks Novice Male and Novice Female separately with the same point values', () => {
		const data = structuredClone(initialData)
		data.participants[0].category = 'Adult - Novice - Male'
		data.participants[1].category = 'Adult - Novice - Female'
		data.problems.find((problem) => problem.id === 'adult-A-1')!.points = 100
		data.scores = [
			{ id: 'male-top', participantId: 'p-024', problemId: 'adult-A-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T01:00:00Z' },
			{ id: 'female-top', participantId: 'p-031', problemId: 'adult-A-1', result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-12T01:01:00Z' },
		]
		const result = calculateRunningTallies(data)
		expect(result.find((item) => item.competitorId === 'p-024')).toMatchObject({ points: 100, position: 1 })
		expect(result.find((item) => item.competitorId === 'p-031')).toMatchObject({ points: 100, position: 1 })
	})
})
