export const adultCategories = [
	'Adult - Novice - Male',
	'Adult - Novice - Female',
	'Adult - Masters - Male',
	'Adult - Masters - Female',
] as const

export const kidsCategory = 'Little Sleigh Bells (kids)'

export function isAdultCategory(value: string): value is (typeof adultCategories)[number] {
	return adultCategories.some((category) => category === value)
}
