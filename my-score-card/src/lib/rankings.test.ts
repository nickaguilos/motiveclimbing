import { describe, expect, it } from 'vitest'
import { initialData } from './model'
import { demoCategoryMates, groupOrganizerStandings, organizerStandingFromRow } from './rankings'

describe('category rankings visibility', () => {
	it('lists only climbers in the signed-in category and audience', () => {
		const data = structuredClone(initialData)
		const viewer = data.participants[0]
		data.participants.push(
			{ ...viewer, id: 'peer', number: '025', name: 'Fellow Climber' },
			{
				...viewer,
				id: 'other-category',
				number: '026',
				category: 'Open · Men',
			},
			{
				...viewer,
				id: 'other-audience',
				number: '027',
				audience: 'kids',
			},
		)
		expect(
			demoCategoryMates(data, viewer).map(
				(mate) => mate.competitor_number,
			),
		).toEqual(['024', '025'])
	})

	it('uses initials for kids', () => {
		const viewer = initialData.participants.find(
			(participant) => participant.audience === 'kids',
		)!
		expect(demoCategoryMates(initialData, viewer)[0].display_name).toBe(
			'S. G.',
		)
	})

	it('excludes test accounts and orders the remaining competitor numbers', () => {
		const data = structuredClone(initialData)
		const viewer = data.participants[0]
		data.participants.push(
			{ ...viewer, id: 'organizer', number: '111' },
			{ ...viewer, id: 'test', number: '311' },
			{ ...viewer, id: 'later', number: '025' },
		)
		expect(demoCategoryMates(data, viewer).map((mate) => mate.competitor_number)).toEqual(['024', '025'])
	})
})

describe('organizer rankings', () => {
	it('shows names and point totals in rank order within each category', () => {
		const rows = [
			{ competitor_number: '203', full_name: 'Third Climber', category: 'Adult - Novice', audience: 'adult' as const, recorded: 0, tops: 0, points: '0', missing_points: 0, provisional_place: null },
			{ competitor_number: '202', full_name: 'Second Climber', category: 'Adult - Novice', audience: 'adult' as const, recorded: 1, tops: 1, points: '200', missing_points: 0, provisional_place: 1 },
			{ competitor_number: '301', full_name: 'Kids Climber', category: 'Kids - Open', audience: 'kids' as const, recorded: 1, tops: 1, points: '100', missing_points: 0, provisional_place: 1 },
			{ competitor_number: '201', full_name: 'First Climber', category: 'Adult - Novice', audience: 'adult' as const, recorded: 1, tops: 1, points: '200', missing_points: 0, provisional_place: 1 },
		]
		const groups = groupOrganizerStandings(rows.map(organizerStandingFromRow))
		expect(groups.map((group) => group.category)).toEqual(['Adult - Novice', 'Kids - Open'])
		expect(groups[0].standings.map((row) => [row.competitor_number, row.display_name, row.points, row.position])).toEqual([
			['201', 'First Climber', 200, 1],
			['202', 'Second Climber', 200, 1],
			['203', 'Third Climber', 0, null],
		])
	})
})
