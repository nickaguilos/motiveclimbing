import { describe, expect, it } from 'vitest'
import { initialData, type Score } from './model'
import { calculateFinalsTallies, finalsProblemPoints, finalsProblemResult } from './finals'

const score = (id: string, result: Score['result'], updatedAt: string, extras: Partial<Score> = {}): Score => ({
	id, participantId: 'climber', problemId: 'finals-1', result,
	attempts: 1, status: 'verified', updatedAt, ...extras,
})

describe('Finals ranking', () => {
	it('starts from zero and uses qualification points only to break a Finals tie', () => {
		const data = structuredClone(initialData)
		data.participants[1].category = data.participants[0].category
		data.problems.find((problem) => problem.id === 'adult-A-1')!.points = 100
		data.problems.find((problem) => problem.id === 'adult-A-2')!.points = 200
		data.scores = [
			score('qual-one', 'top', '2026-12-12T01:00:00Z', { participantId: 'p-024', problemId: 'adult-A-1' }),
			score('qual-two', 'top', '2026-12-12T01:00:00Z', { participantId: 'p-031', problemId: 'adult-A-2' }),
		]
		const finals = [
			score('final-one', 'top', '2026-12-12T02:00:00Z', { participantId: 'p-024' }),
			score('final-two', 'top', '2026-12-12T02:00:00Z', { participantId: 'p-031' }),
		]
		const tallies = calculateFinalsTallies(data, finals)
		expect(tallies.find((item) => item.competitorId === 'p-024')).toMatchObject({ points: 25, qualificationPoints: 100, position: 2 })
		expect(tallies.find((item) => item.competitorId === 'p-031')).toMatchObject({ points: 25, qualificationPoints: 200, position: 1 })
	})

	it('uses fewer tries to Top, then Zone, after points are tied', () => {
		const data = structuredClone(initialData)
		data.participants[1].category = data.participants[0].category
		data.scores = []
		const finals = [
			score('a-f1-fail', 'no-send', '2026-12-12T01:00:00Z', { participantId: 'p-024' }),
			score('a-f1-top', 'top', '2026-12-12T02:00:00Z', { participantId: 'p-024' }),
			score('b-f1-fail', 'no-send', '2026-12-12T01:00:00Z', { participantId: 'p-031' }),
			score('b-f1-top', 'top', '2026-12-12T02:00:00Z', { participantId: 'p-031' }),
			score('a-f2-zone', 'zone', '2026-12-12T03:00:00Z', { participantId: 'p-024', problemId: 'finals-2' }),
			score('b-f2-fail', 'no-send', '2026-12-12T03:00:00Z', { participantId: 'p-031', problemId: 'finals-2' }),
			score('b-f2-zone', 'zone', '2026-12-12T04:00:00Z', { participantId: 'p-031', problemId: 'finals-2' }),
		]
		const tallies = calculateFinalsTallies(data, finals)
		expect(tallies.find((item) => item.competitorId === 'p-024')).toMatchObject({ points: 35, topTries: 2, zoneTries: 3, position: 1 })
		expect(tallies.find((item) => item.competitorId === 'p-031')).toMatchObject({ points: 35, topTries: 2, zoneTries: 4, position: 2 })
	})

	it('shares a place when all Finals tie breakers are equal', () => {
		const data = structuredClone(initialData)
		data.participants[1].category = data.participants[0].category
		data.scores = []
		const finals = [
			score('first', 'top', '2026-12-12T01:00:00Z', { participantId: 'p-024' }),
			score('second', 'top', '2026-12-12T01:00:00Z', { participantId: 'p-031' }),
		]
		const tallies = calculateFinalsTallies(data, finals)
		expect(tallies.filter((item) => ['p-024', 'p-031'].includes(item.competitorId)).map((item) => item.position)).toEqual([1, 1])
	})
})

describe('Finals problem result', () => {
	it('keeps a previous Zone or Top after a later No send', () => {
		const scores = [
			score('one', 'no-send', '2026-12-12T01:00:00Z'),
			score('two', 'zone', '2026-12-12T02:00:00Z'),
			score('three', 'no-send', '2026-12-12T03:00:00Z'),
		]
		expect(finalsProblemResult(scores, 'climber', 'finals-1')).toMatchObject({ result: 'zone', zoneTries: 2 })
		expect(finalsProblemPoints('zone')).toBe(10)
		scores.push(score('four', 'top', '2026-12-12T04:00:00Z'))
		scores.push(score('five', 'no-send', '2026-12-12T05:00:00Z'))
		expect(finalsProblemResult(scores, 'climber', 'finals-1')).toMatchObject({ result: 'top', topTries: 4, zoneTries: 2 })
		expect(finalsProblemPoints('top')).toBe(25)
	})

	it('lets an organizer correction override earlier marks', () => {
		const scores = [
			score('one', 'top', '2026-12-12T01:00:00Z'),
			score('two', 'zone', '2026-12-12T02:00:00Z', { organizerLocked: true }),
		]
		expect(finalsProblemResult(scores, 'climber', 'finals-1').result).toBe('zone')
		scores[1] = { ...scores[1], status: 'rejected' }
		expect(finalsProblemResult(scores, 'climber', 'finals-1').result).toBeNull()
	})

	it('uses a manually entered result and attempt counts over self-reported turns', () => {
		const data = structuredClone(initialData)
		data.scores = []
		data.finalsMarks = [{ competitorId: 'p-024', problemId: 'finals-1', result: 'top', topTries: 3, zoneTries: 2 }]
		const history = [score('one', 'no-send', '2026-12-12T01:00:00Z', { participantId: 'p-024' })]
		expect(finalsProblemResult(history, 'p-024', 'finals-1', data.finalsMarks)).toEqual({ result: 'top', topTries: 3, zoneTries: 2 })
		expect(calculateFinalsTallies(data, history).find((item) => item.competitorId === 'p-024')).toMatchObject({ points: 25, topTries: 3, zoneTries: 2 })
	})
})
