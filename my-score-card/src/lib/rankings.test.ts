import { describe, expect, it } from 'vitest'
import { initialData } from './model'
import { demoCategoryMates } from './rankings'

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
