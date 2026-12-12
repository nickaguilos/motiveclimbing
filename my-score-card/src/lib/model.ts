export type RoundId = 'adult-qualification' | 'kids' | 'finals'
export type Result = 'top' | 'zone' | 'no-send'
export type ScoreStatus = 'pending' | 'verified' | 'rejected'

export interface Round {
	id: RoundId
	name: string
	audience: 'adult' | 'kids'
	open: boolean
}

export interface Problem {
	id: string
	roundId: RoundId
	wall: string
	number: number
	points: number | null
}

export interface Participant {
	id: string
	number: string
	name: string
	category: string
	audience: 'adult' | 'kids'
	checkedIn: boolean
}

export interface Score {
	id: string
	participantId: string
	problemId: string
	result: Result
	attempts: number | null
	status: ScoreStatus
	updatedAt: string
	organizerLocked?: boolean
}

export interface FinalsManualMark {
	competitorId: string
	problemId: string
	result: Result
	topTries: number | null
	zoneTries: number | null
}

export interface AuditEntry {
	id: string
	at: string
	action: string
	detail: string
}

export interface AppData {
	version: 1
	participants: Participant[]
	rounds: Round[]
	problems: Problem[]
	scores: Score[]
	finalsMarks: FinalsManualMark[]
	audit: AuditEntry[]
}

const adultProblems: Problem[] = ['A', 'B', 'C'].flatMap((wall) =>
	Array.from({ length: 10 }, (_, index) => ({
		id: `adult-${wall}-${index + 1}`,
		roundId: 'adult-qualification' as const,
		wall,
		number: index + 1,
		points: null,
	})),
).map((problem) =>
	// Keep the ID stable so saved scores and point values follow the moved route.
	problem.id === 'adult-C-10' ? { ...problem, wall: 'B', number: 11 } : problem,
)

export const initialData: AppData = {
	version: 1,
	participants: [
		{
			id: 'p-024',
			number: '024',
			name: 'Juan Dela Cruz',
			category: 'Novice · Men',
			audience: 'adult',
			checkedIn: true,
		},
		{
			id: 'p-031',
			number: '031',
			name: 'Mika Reyes',
			category: 'Novice · Women',
			audience: 'adult',
			checkedIn: true,
		},
		{
			id: 'p-042',
			number: '042',
			name: 'Alex Santos',
			category: 'Open · Men',
			audience: 'adult',
			checkedIn: false,
		},
		{
			id: 'p-105',
			number: '105',
			name: 'Sam Garcia',
			category: 'Kids',
			audience: 'kids',
			checkedIn: true,
		},
	],
	rounds: [
		{
			id: 'adult-qualification',
			name: 'Qualification',
			audience: 'adult',
			open: true,
		},
		{ id: 'kids', name: 'Kids round', audience: 'kids', open: true },
		{ id: 'finals', name: 'Finals', audience: 'adult', open: false },
	],
	problems: [
		...adultProblems,
		...Array.from({ length: 6 }, (_, index) => ({
			id: `kids-${index + 1}`,
			roundId: 'kids' as const,
			wall: 'Kids',
			number: index + 1,
			points: null,
		})),
		...Array.from({ length: 3 }, (_, index) => ({
			id: `finals-${index + 1}`,
			roundId: 'finals' as const,
			wall: 'Finals',
			number: index + 1,
			points: null,
		})),
	],
	scores: [
		{
			id: 's-1',
			participantId: 'p-024',
			problemId: 'adult-A-1',
			result: 'top',
			attempts: 1,
			status: 'verified',
			updatedAt: '2026-12-06T08:00:00.000Z',
		},
		{
			id: 's-2',
			participantId: 'p-024',
			problemId: 'adult-A-2',
			result: 'no-send',
			attempts: 1,
			status: 'verified',
			updatedAt: '2026-12-06T08:05:00.000Z',
		},
		{
			id: 's-3',
			participantId: 'p-031',
			problemId: 'adult-B-1',
			result: 'top',
			attempts: 1,
			status: 'verified',
			updatedAt: '2026-12-06T08:09:00.000Z',
		},
		{
			id: 's-4',
			participantId: 'p-105',
			problemId: 'kids-1',
			result: 'top',
			attempts: 1,
			status: 'verified',
			updatedAt: '2026-12-06T08:10:00.000Z',
		},
	],
	finalsMarks: [],
	audit: [],
}

export function problemLabel(problem: Problem): string {
	return `${problem.wall} · ${String(problem.number).padStart(2, '0')}`
}

export function getLatestScore(
	scores: Score[],
	participantId: string,
	problemId: string,
): Score | undefined {
	return scores.find(
		(score) =>
			score.participantId === participantId &&
			score.problemId === problemId,
	)
}

export function resultOptionsForRound(roundId: RoundId): Result[] {
	return roundId === 'adult-qualification'
		? ['top', 'no-send']
		: ['top', 'zone', 'no-send']
}

export function isResultAllowed(roundId: RoundId, result: Result): boolean {
	return resultOptionsForRound(roundId).includes(result)
}

// Counts are descriptive only. No official points, ordering, tie-breaks, or finalist cutoff is inferred.
export function countResults(
	scores: Score[],
	participantId: string,
	problemIds: string[],
	roundId: RoundId,
) {
	const recorded = scores.filter(
		(score) =>
			score.participantId === participantId &&
			problemIds.includes(score.problemId) &&
			score.status === 'verified' &&
			isResultAllowed(roundId, score.result),
	)
	return {
		tops: recorded.filter((score) => score.result === 'top').length,
		zones: recorded.filter((score) => score.result === 'zone').length,
		recorded: recorded.length,
		pending: scores.filter(
			(score) =>
				score.participantId === participantId &&
				problemIds.includes(score.problemId) &&
				score.status === 'pending',
		).length,
	}
}
