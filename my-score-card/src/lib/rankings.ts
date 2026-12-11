import type { AppData, Participant } from './model'

export interface CategoryMate {
	competitor_number: string
	display_name: string
	is_self: boolean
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
