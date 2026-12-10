import { describe, expect, it } from 'vitest'
import { initialData, type Score } from './model'
import { organizerDataFromSnapshot } from './organizerRemote'

describe('organizer snapshot', () => {
	it('counts only the latest submission per competitor and problem while keeping the full log', () => {
		const older: Score = {
			id: 'older', participantId: 'p-024', problemId: 'adult-A-1',
			result: 'top', attempts: 1, status: 'verified', updatedAt: '2026-12-10T01:00:00Z',
		}
		const newer: Score = {
			...older, id: 'newer', result: 'no-send', status: 'pending', updatedAt: '2026-12-10T02:00:00Z',
		}
		const snapshot = {
			participants: initialData.participants,
			rounds: initialData.rounds,
			scores: [older, newer],
			audit: [],
		}
		const { data, scoreLog } = organizerDataFromSnapshot(snapshot)
		expect(data.scores).toEqual([newer])
		expect(scoreLog).toEqual([newer, older])
	})
})
