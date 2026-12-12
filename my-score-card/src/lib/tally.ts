import { isResultAllowed, type AppData, type RoundId, type Score } from './model'

export interface RunningTally {
	competitorId: string
	roundId: Extract<RoundId, 'adult-qualification' | 'kids'>
	recorded: number
	tops: number
	points: number | null
	missingPoints: number
	position: number | null
}

export interface RunningTallyRow {
	competitor_id: string
	round_id: RunningTally['roundId']
	recorded: number
	tops: number
	points: number | string | null
	missing_points: number
	provisional_place: number | string | null
}

export function tallyFromRow(row: RunningTallyRow): RunningTally {
	return {
		competitorId: row.competitor_id,
		roundId: row.round_id,
		recorded: row.recorded,
		tops: row.tops,
		points: row.points === null ? null : Number(row.points),
		missingPoints: row.missing_points,
		position: row.provisional_place === null ? null : Number(row.provisional_place),
	}
}

export function calculateRunningTallies(data: AppData): RunningTally[] {
	const problems = new Map(data.problems.map((problem) => [problem.id, problem]))
	const latest = new Map<string, Score>()
	for (const score of [...data.scores].sort((a, b) =>
		b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
	)) {
		const key = `${score.participantId}:${score.problemId}`
		if (!latest.has(key)) latest.set(key, score)
	}
	const tallies = data.participants
		.filter((participant) => !['111', '311'].includes(participant.number))
		.map((participant) => {
			const roundId = participant.audience === 'kids' ? 'kids' : 'adult-qualification'
			const recordedScores = [...latest.values()].filter((score) =>
				score.participantId === participant.id && score.status === 'verified' &&
				problems.get(score.problemId)?.roundId === roundId &&
				isResultAllowed(roundId, score.result),
			)
			const topped = recordedScores.filter((score) => score.result === 'top')
			const missingPoints = topped.filter((score) => problems.get(score.problemId)?.points === null).length
			return {
				competitorId: participant.id,
				roundId,
				recorded: recordedScores.length,
				tops: topped.length,
				points: missingPoints > 0 ? null : topped.reduce((total, score) => total + (problems.get(score.problemId)?.points ?? 0), 0),
				missingPoints,
				position: null,
			} satisfies RunningTally
		})
	const groups = new Map<string, RunningTally[]>()
	for (const tally of tallies) {
		const participant = data.participants.find((item) => item.id === tally.competitorId)!
		const key = `${participant.audience}:${participant.category}`
		groups.set(key, [...(groups.get(key) ?? []), tally])
	}
	for (const group of groups.values()) {
		const eligible = group.filter((item) => item.recorded > 0 && item.points !== null)
			.sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
		let previousPoints: number | null = null
		let previousPosition = 0
		eligible.forEach((item, index) => {
			item.position = item.points === previousPoints ? previousPosition : index + 1
			previousPoints = item.points
			previousPosition = item.position
		})
	}
	return tallies
}
