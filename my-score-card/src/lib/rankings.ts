import type { AppData, Participant } from './model'
import { calculateRunningTallies } from './tally'

export interface CategoryMate {
	competitor_number: string
	display_name: string
	is_self: boolean
}

export interface CategoryStanding extends CategoryMate {
	recorded: number
	tops: number
	points: number | null
	missingPoints: number
	position: number | null
}

export interface CategoryStandingRow extends CategoryMate {
	recorded: number
	tops: number
	points: number | string | null
	missing_points: number
	provisional_place: number | string | null
}

export interface OrganizerStanding extends CategoryStanding {
	category: string
	audience: 'adult' | 'kids'
}

export interface OrganizerStandingRow extends Omit<CategoryStandingRow, 'display_name' | 'is_self'> {
	full_name: string
	category: string
	audience: 'adult' | 'kids'
}

export function categoryStandingFromRow(row: CategoryStandingRow): CategoryStanding {
	return {
		competitor_number: row.competitor_number,
		display_name: row.display_name,
		is_self: row.is_self,
		recorded: row.recorded,
		tops: row.tops,
		points: row.points === null ? null : Number(row.points),
		missingPoints: row.missing_points,
		position: row.provisional_place === null ? null : Number(row.provisional_place),
	}
}

export function organizerStandingFromRow(row: OrganizerStandingRow): OrganizerStanding {
	return {
		...categoryStandingFromRow({ ...row, display_name: row.full_name, is_self: false }),
		category: row.category,
		audience: row.audience,
	}
}

export function groupOrganizerStandings(standings: OrganizerStanding[]) {
	const groups = new Map<string, { category: string; audience: OrganizerStanding['audience']; standings: OrganizerStanding[] }>()
	for (const standing of standings) {
		const key = `${standing.audience}:${standing.category}`
		const group = groups.get(key) ?? { category: standing.category, audience: standing.audience, standings: [] }
		group.standings.push(standing)
		groups.set(key, group)
	}
	return [...groups.values()]
		.sort((a, b) => a.audience.localeCompare(b.audience) || a.category.localeCompare(b.category))
		.map((group) => ({
			...group,
			standings: group.standings.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) ||
				Number(a.competitor_number) - Number(b.competitor_number)),
		}))
}

function initials(name: string) {
	return name
		.trim()
		.split(/\s+/)
		.map((part) => `${part[0]?.toUpperCase() ?? ''}.`)
		.join(' ')
}

export function demoCategoryMates(
	data: AppData,
	viewer: Participant,
	nickname = '',
): CategoryMate[] {
	return data.participants
		.filter(
			(mate) =>
				mate.audience === viewer.audience &&
				mate.category === viewer.category &&
				mate.number !== '111' &&
				mate.number !== '311',
		)
		.sort((a, b) => Number(a.number) - Number(b.number))
		.map((mate) => ({
			competitor_number: mate.number,
			display_name:
				mate.audience === 'kids'
					? initials(mate.name)
					: mate.id === viewer.id && nickname.trim()
						? nickname.trim()
						: `Climber #${mate.number}`,
			is_self: mate.id === viewer.id,
		}))
}

export function demoCategoryStandings(
	data: AppData,
	viewer: Participant,
	nickname = '',
): CategoryStanding[] {
	const tallies = new Map(calculateRunningTallies(data).map((item) => [item.competitorId, item]))
	return demoCategoryMates(data, viewer, nickname)
		.map((mate) => {
			const participant = data.participants.find((item) => item.number === mate.competitor_number)
			const tally = participant ? tallies.get(participant.id) : undefined
			return {
				...mate,
				recorded: tally?.recorded ?? 0,
				tops: tally?.tops ?? 0,
				points: tally ? tally.points : 0,
				missingPoints: tally?.missingPoints ?? 0,
				position: tally?.position ?? null,
			}
		})
		.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) ||
			Number(a.competitor_number) - Number(b.competitor_number))
}
