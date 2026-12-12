import type { AppData, FinalsManualMark, Score } from './model'
import { calculateRunningTallies } from './tally'

export const finalsTopPoints = 25
export const finalsZonePoints = 10

export interface FinalsProblemResult {
	result: Score['result'] | null
	topTries: number | null
	zoneTries: number | null
}

export function finalsProblemResult(scores: Score[], participantId: string, problemId: string, manualMarks: FinalsManualMark[] = []): FinalsProblemResult {
	const manual = manualMarks.find((mark) => mark.competitorId === participantId && mark.problemId === problemId)
	if (manual) return { result: manual.result, topTries: manual.topTries, zoneTries: manual.zoneTries }
	const history = scores
		.filter((score) => score.participantId === participantId && score.problemId === problemId)
		.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id))
	const latest = history.at(-1)
	if (latest?.organizerLocked && latest.status !== 'verified') {
		return { result: null, topTries: null, zoneTries: null }
	}
	const verified = history.filter((score) => score.status === 'verified')
	const firstTop = verified.findIndex((score) => score.result === 'top')
	const firstZone = verified.findIndex((score) => score.result === 'top' || score.result === 'zone')
	if (latest?.organizerLocked) {
		return {
			result: latest.result,
			topTries: latest.result === 'top' ? verified.length : null,
			zoneTries: latest.result !== 'no-send' ? verified.length : null,
		}
	}
	return {
		result: firstTop >= 0 ? 'top' : firstZone >= 0 ? 'zone' : verified.length > 0 ? 'no-send' : null,
		topTries: firstTop >= 0 ? firstTop + 1 : null,
		zoneTries: firstZone >= 0 ? firstZone + 1 : null,
	}
}

export function finalsProblemPoints(result: FinalsProblemResult['result']): number {
	return result === 'top' ? finalsTopPoints : result === 'zone' ? finalsZonePoints : 0
}

export interface FinalsTally {
	competitorId: string
	recorded: number
	tops: number
	zones: number
	points: number
	qualificationPoints: number | null
	topTries: number
	zoneTries: number
	position: number | null
}

export interface FinalsTallyRow {
	competitor_id: string
	recorded: number
	tops: number
	zones: number
	finals_points: number
	qualification_points: number | string | null
	top_tries: number
	zone_tries: number
	provisional_place: number | string | null
}

export interface FinalsManualMarkRow {
	competitor_id: string
	problem_id: string
	result: FinalsManualMark['result']
	top_tries: number | null
	zone_tries: number | null
}

export interface FinalsScoreEntry {
	problemId: string
	result: Score['result'] | null
	topTries: number | null
	zoneTries: number | null
}

export function finalsManualMarkFromRow(row: FinalsManualMarkRow): FinalsManualMark {
	return {
		competitorId: row.competitor_id,
		problemId: row.problem_id,
		result: row.result,
		topTries: row.top_tries,
		zoneTries: row.zone_tries,
	}
}

export interface FinalsStanding {
	competitor_number: string
	display_name: string
	is_self: boolean
	category?: string
	recorded: number
	tops: number
	zones: number
	points: number
	qualificationPoints: number | null
	topTries: number
	zoneTries: number
	position: number | null
}

export interface FinalsStandingRow {
	competitor_number: string
	display_name?: string
	full_name?: string
	is_self?: boolean
	category?: string
	recorded: number
	tops: number
	zones: number
	finals_points: number
	qualification_points: number | string | null
	top_tries: number
	zone_tries: number
	provisional_place: number | string | null
}

export function finalsStandingFromRow(row: FinalsStandingRow): FinalsStanding {
	return {
		competitor_number: row.competitor_number,
		display_name: row.display_name ?? row.full_name ?? `Climber #${row.competitor_number}`,
		is_self: row.is_self ?? false,
		category: row.category,
		recorded: row.recorded,
		tops: row.tops,
		zones: row.zones,
		points: row.finals_points,
		qualificationPoints: row.qualification_points === null ? null : Number(row.qualification_points),
		topTries: row.top_tries,
		zoneTries: row.zone_tries,
		position: row.provisional_place === null ? null : Number(row.provisional_place),
	}
}

export function finalsTallyFromRow(row: FinalsTallyRow): FinalsTally {
	return {
		competitorId: row.competitor_id,
		recorded: row.recorded,
		tops: row.tops,
		zones: row.zones,
		points: row.finals_points,
		qualificationPoints: row.qualification_points === null ? null : Number(row.qualification_points),
		topTries: row.top_tries,
		zoneTries: row.zone_tries,
		position: row.provisional_place === null ? null : Number(row.provisional_place),
	}
}

export function calculateFinalsTallies(data: AppData, history: Score[]): FinalsTally[] {
	const qualifierPoints = new Map(calculateRunningTallies(data).map((item) => [item.competitorId, item.points]))
	const tallies = data.participants
		.filter((participant) => participant.audience === 'adult' && !['111', '311'].includes(participant.number))
		.map((participant) => {
			const marks = [1, 2, 3].map((number) => finalsProblemResult(history, participant.id, `finals-${number}`, data.finalsMarks))
			return {
				competitorId: participant.id,
				recorded: marks.filter((mark) => mark.result !== null).length,
				tops: marks.filter((mark) => mark.result === 'top').length,
				zones: marks.filter((mark) => mark.result === 'zone').length,
				points: marks.reduce((sum, mark) => sum + finalsProblemPoints(mark.result), 0),
				qualificationPoints: qualifierPoints.get(participant.id) ?? null,
				topTries: marks.reduce((sum, mark) => sum + (mark.topTries ?? 0), 0),
				zoneTries: marks.reduce((sum, mark) => sum + (mark.zoneTries ?? 0), 0),
				position: null,
			} satisfies FinalsTally
		})
	const groups = new Map<string, FinalsTally[]>()
	for (const tally of tallies) {
		const category = data.participants.find((participant) => participant.id === tally.competitorId)!.category
		groups.set(category, [...(groups.get(category) ?? []), tally])
	}
	for (const group of groups.values()) {
		const ranked = group.filter((item) => item.recorded > 0 && item.qualificationPoints !== null)
			.sort((a, b) => b.points - a.points || (b.qualificationPoints ?? 0) - (a.qualificationPoints ?? 0) ||
				a.topTries - b.topTries || a.zoneTries - b.zoneTries)
		let previous: FinalsTally | null = null
		let previousPosition = 0
		ranked.forEach((item, index) => {
			item.position = previous && item.points === previous.points &&
				item.qualificationPoints === previous.qualificationPoints &&
				item.topTries === previous.topTries && item.zoneTries === previous.zoneTries
				? previousPosition : index + 1
			previous = item
			previousPosition = item.position
		})
	}
	return tallies
}
