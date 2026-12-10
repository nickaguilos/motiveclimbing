import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { defaultAvatarUrl, getOrCreateAvatar, randomizeAvatar } from './avatar'
import type { Participant } from './model'
import { photoToDataUrl, prepareProfilePhoto } from './photo'
import { supabase } from './supabase'
import { useStore } from './store'

const SESSION_KEY = 'my-score-card-demo-session-v1'
const PROFILES_KEY = 'my-score-card-demo-profiles-v1'
const PHOTOS_KEY = 'my-score-card-demo-photos-v1'
const REMOTE_ACCOUNT_KEY = 'my-score-card-remote-account-v1'
const PHOTO_BUCKET = 'competitor-photos'
const SAMPLE_PINS: Record<string, string> = { '024': '4827' }

interface Profile { nickname: string; onboarded: boolean }
interface CachedRemoteAccount { userId: string; participant: Participant; profile: Profile }

function readRemoteAccount(): CachedRemoteAccount | null {
	try {
		const value = localStorage.getItem(REMOTE_ACCOUNT_KEY)
		return value ? JSON.parse(value) as CachedRemoteAccount : null
	} catch { return null }
}

function saveRemoteAccount(account: CachedRemoteAccount | null) {
	try {
		if (account) localStorage.setItem(REMOTE_ACCOUNT_KEY, JSON.stringify(account))
		else localStorage.removeItem(REMOTE_ACCOUNT_KEY)
	} catch { /* An online session still works without offline account storage. */ }
}
interface AuthValue {
	mode: 'demo' | 'supabase'
	ready: boolean
	participantId: string | null
	participant: Participant | null
	profile: Profile | null
	avatarUrl: string
	photoUrl: string | null
	uploadPhoto: (file: File) => Promise<void>
	login: (number: string, pin: string) => Promise<boolean>
	completeOnboarding: (nickname: string) => Promise<boolean>
	logout: () => Promise<void>
}
const Auth = createContext<AuthValue | null>(null)

function useParticipantAvatar(participantId: string | null) {
	const [avatarUrl, setAvatarUrl] = useState(() => participantId ? getOrCreateAvatar(participantId) : defaultAvatarUrl)
	useEffect(() => {
		setAvatarUrl(participantId ? getOrCreateAvatar(participantId) : defaultAvatarUrl)
	}, [participantId])
	return [avatarUrl, setAvatarUrl] as const
}

function readSession(): string | null {
	try { return localStorage.getItem(SESSION_KEY) } catch { return null }
}
function readProfiles(): Record<string, Profile> {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? '{}')
		if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, Profile>
	} catch { /* Start with empty demo profiles. */ }
	return {}
}
function readPhotos(): Record<string, string> {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(PHOTOS_KEY) ?? '{}')
		if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, string>
	} catch { /* Start with no demo photos. */ }
	return {}
}

function DemoAuthProvider({ children }: { children: ReactNode }) {
	const { data } = useStore()
	const [savedParticipantId, setParticipantId] = useState(readSession)
	const [profiles, setProfiles] = useState(readProfiles)
	const [photos, setPhotos] = useState(readPhotos)
	const participant = data.participants.find((item) => item.id === savedParticipantId) ?? null
	const participantId = participant?.id ?? null
	const profile = participantId ? profiles[participantId] ?? null : null
	const [avatarUrl, setAvatarUrl] = useParticipantAvatar(participantId)
	const photoUrl = participantId ? photos[participantId] ?? null : null

	useEffect(() => {
		try {
			if (participantId) localStorage.setItem(SESSION_KEY, participantId)
			else localStorage.removeItem(SESSION_KEY)
		} catch { /* The demo still works until this tab closes. */ }
	}, [participantId])
	useEffect(() => {
		try { localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)) } catch { /* Ignore unavailable demo storage. */ }
	}, [profiles])

	const login = async (number: string, pin: string) => {
		const account = data.participants.find((item) => item.number === number.trim())
		if (!account || SAMPLE_PINS[account.number] !== pin) return false
		setAvatarUrl(randomizeAvatar(account.id))
		setParticipantId(account.id)
		return true
	}
	const completeOnboarding = async (nickname: string) => {
		if (!participantId) return false
		setProfiles((current) => ({ ...current, [participantId]: { nickname: nickname.trim().slice(0, 32), onboarded: true } }))
		return true
	}
	const uploadPhoto = async (file: File) => {
		if (!participantId) throw new Error('Log in before adding a photo.')
		const photo = await prepareProfilePhoto(file)
		const next = { ...photos, [participantId]: await photoToDataUrl(photo) }
		try { localStorage.setItem(PHOTOS_KEY, JSON.stringify(next)) }
		catch { throw new Error('Could not save this photo on this device.') }
		setPhotos(next)
	}
	const logout = async () => setParticipantId(null)
	return <Auth.Provider value={{ mode: 'demo', ready: true, participantId, participant, profile, avatarUrl, photoUrl, uploadPhoto, login, completeOnboarding, logout }}>{children}</Auth.Provider>
}

function RemoteAuthProvider({ children }: { children: ReactNode }) {
	const [participant, setParticipant] = useState<Participant | null>(null)
	const [profile, setProfile] = useState<Profile | null>(null)
	const [photoUrl, setPhotoUrl] = useState<string | null>(null)
	const [ready, setReady] = useState(false)
	const [avatarUrl, setAvatarUrl] = useParticipantAvatar(participant?.id ?? null)

	async function loadParticipant(userId: string): Promise<Participant | null> {
		if (!supabase) return null
		const { data, error } = await supabase.from('competitors')
			.select('id, competitor_number, full_name, category, audience, checked_in, nickname, onboarded')
			.maybeSingle()
		if (error) {
			const cached = readRemoteAccount()
			if (cached?.userId === userId) {
				setParticipant(cached.participant)
				setProfile(cached.profile)
				return cached.participant
			}
		}
		if (error || !data) {
			setParticipant(null)
			setProfile(null)
			setPhotoUrl(null)
			return null
		}
		const account: Participant = {
			id: data.id,
			number: data.competitor_number,
			name: data.full_name,
			category: data.category,
			audience: data.audience,
			checkedIn: data.checked_in,
		}
		setParticipant(account)
		const nextProfile = { nickname: data.nickname, onboarded: data.onboarded }
		setProfile(nextProfile)
		saveRemoteAccount({ userId, participant: account, profile: nextProfile })
		setAvatarUrl(getOrCreateAvatar(account.id))
		const { data: signedPhoto } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(`${account.id}/profile.jpg`, 24 * 60 * 60)
		setPhotoUrl(signedPhoto?.signedUrl ?? null)
		return account
	}

	useEffect(() => {
		if (!supabase) return
		let active = true
		void supabase.auth.getSession().then(async ({ data }) => {
			if (data.session && active) await loadParticipant(data.session.user.id)
			else if (!navigator.onLine && active) {
				const cached = readRemoteAccount()
				if (cached) {
					setParticipant(cached.participant)
					setProfile(cached.profile)
				}
			}
			if (active) setReady(true)
		})
		const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
			if (event === 'SIGNED_OUT') {
				if (navigator.onLine) saveRemoteAccount(null)
				setParticipant(null)
				setProfile(null)
				setPhotoUrl(null)
			}
		})
		const onVisible = () => {
			if (document.visibilityState !== 'visible' || !navigator.onLine) return
			void supabase?.auth.getSession().then(({ data }) => {
				if (data.session && active) void loadParticipant(data.session.user.id)
			})
		}
		document.addEventListener('visibilitychange', onVisible)
		return () => {
			active = false
			subscription.subscription.unsubscribe()
			document.removeEventListener('visibilitychange', onVisible)
		}
	}, [])

	const login = async (number: string, pin: string) => {
		if (!supabase) return false
		const { data: sessionData } = await supabase.auth.getSession()
		let userId = sessionData.session?.user.id
		if (!userId) {
			const { data, error } = await supabase.auth.signInAnonymously()
			if (error) return false
			userId = data.user?.id
		}
		if (!userId) return false
		const { error } = await supabase.functions.invoke('competitor-login', { body: { number: number.trim(), pin } })
		if (error) return false
		const account = await loadParticipant(userId)
		if (!account) return false
		setAvatarUrl(randomizeAvatar(account.id))
		return true
	}
	const completeOnboarding = async (nickname: string) => {
		if (!supabase || !participant) return false
		const cleanNickname = nickname.trim().slice(0, 32)
		const { error } = await supabase.from('competitors')
			.update({ nickname: cleanNickname, onboarded: true })
			.eq('id', participant.id)
		if (error) return false
		setProfile({ nickname: cleanNickname, onboarded: true })
		const { data: sessionData } = await supabase.auth.getSession()
		if (sessionData.session) saveRemoteAccount({
			userId: sessionData.session.user.id,
			participant,
			profile: { nickname: cleanNickname, onboarded: true },
		})
		return true
	}
	const uploadPhoto = async (file: File) => {
		if (!supabase || !participant) throw new Error('Log in before adding a photo.')
		const photo = await prepareProfilePhoto(file)
		const path = `${participant.id}/profile.jpg`
		const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, photo, {
			upsert: true,
			contentType: 'image/jpeg',
			cacheControl: '3600'
		})
		if (error) throw new Error('Could not upload your photo. Please try again.')
		const { data: signedPhoto, error: signedError } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 24 * 60 * 60)
		if (signedError || !signedPhoto) throw new Error('Photo saved, but could not display it. Please try again.')
		setPhotoUrl(signedPhoto.signedUrl)
	}
	const logout = async () => {
		setParticipant(null)
		setProfile(null)
		setPhotoUrl(null)
		saveRemoteAccount(null)
		await supabase?.auth.signOut()
	}
	return <Auth.Provider value={{ mode: 'supabase', ready, participantId: participant?.id ?? null, participant, profile, avatarUrl, photoUrl, uploadPhoto, login, completeOnboarding, logout }}>{children}</Auth.Provider>
}

export function AuthProvider({ children }: { children: ReactNode }) {
	return supabase ? <RemoteAuthProvider>{children}</RemoteAuthProvider> : <DemoAuthProvider>{children}</DemoAuthProvider>
}
export function useAuth(): AuthValue {
	const value = useContext(Auth)
	if (!value) throw new Error('AuthProvider is missing')
	return value
}
