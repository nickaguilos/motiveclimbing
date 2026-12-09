const AVATAR_IDS = [
	'd2078ffd627847eaa453bb39141cdfd6',
	'a32f36a0b0bbe7e008413697da3b2f9d',
	'a84e32424b61b2c7a0c4e9d6451375c2',
	'd068cbe60bb76954110ae366d7bb69d9',
	'6bff1692e77c36e5effde3d6f48fab6e',
	'309b198fb7a7031333cf6915cd075c1b',
	'c3ad02b4c56a73d312f9ea35ec8bcee8',
	'd0abec8806a4ef6ff256a391f63d5c73',
	'6c54c7c35a2190dca17dac7ba729c061',
	'a832a85be8f8e42b0180189d1cf26cb9',
	'fa4e95c4134c9a5557fc3efb59bff42e',
	'09d1ff61311e1f04032402ba8caead83',
	'2d6e2c0595b86decd13a56e65692bf59',
	'b4253a17437663180b54953f9360f43c',
	'0b97563c41e025e6c761db36833159f3',
	'c0515d27f50e828469ba5468e4c8c739',
] as const

const STORAGE_PREFIX = 'my-score-card-avatar-v1:'
const avatarUrl = (id: string) => `https://doodleipsum.com/256x256/avatar-2?i=${id}`

export const defaultAvatarUrl = avatarUrl(AVATAR_IDS[0])

function storedAvatar(participantId: string): string | null {
	try {
		const value = localStorage.getItem(`${STORAGE_PREFIX}${participantId}`)
		return value && AVATAR_IDS.some((id) => value === avatarUrl(id)) ? value : null
	} catch {
		return null
	}
}

export function getOrCreateAvatar(participantId: string): string {
	return storedAvatar(participantId) ?? randomizeAvatar(participantId)
}

export function randomizeAvatar(participantId: string): string {
	const previous = storedAvatar(participantId)
	const choices = AVATAR_IDS.filter((id) => avatarUrl(id) !== previous)
	const next = avatarUrl(choices[Math.floor(Math.random() * choices.length)])
	try {
		localStorage.setItem(`${STORAGE_PREFIX}${participantId}`, next)
	} catch { /* Keep the avatar for this session when storage is unavailable. */ }
	return next
}
