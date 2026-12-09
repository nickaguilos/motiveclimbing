import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export function Onboarding() {
	const { ready, participant, profile, avatarUrl, photoUrl, uploadPhoto, completeOnboarding } = useAuth()
	const navigate = useNavigate()
	const [nickname, setNickname] = useState('')
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState('')
	const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null)
	const [previewUrl, setPreviewUrl] = useState<string | null>(null)

	useEffect(() => {
		if (!selectedPhoto) {
			setPreviewUrl(null)
			return
		}
		const url = URL.createObjectURL(selectedPhoto)
		setPreviewUrl(url)
		return () => URL.revokeObjectURL(url)
	}, [selectedPhoto])

	if (!ready) return <main className="access-page container flex-grow-1" role="status">Opening your scorecard…</main>
	if (!participant) return <Navigate to="/login" replace />
	if (profile?.onboarded) return <Navigate to="/scorecard" replace />

	const selectPhoto = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0] ?? null
		setError('')
		if (file && (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024)) {
			setError('Choose an image smaller than 10 MB.')
			event.target.value = ''
			return
		}
		setSelectedPhoto(file)
	}

	const finish = async (event?: FormEvent, skipPhoto = false) => {
		event?.preventDefault()
		setBusy(true)
		setError('')
		try {
			if (selectedPhoto && !skipPhoto) await uploadPhoto(selectedPhoto)
			if (!await completeOnboarding(skipPhoto ? '' : nickname)) throw new Error('Could not save your profile. Please try again.')
			navigate('/scorecard', { replace: true })
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'Could not save your profile. Please try again.')
			setBusy(false)
		}
	}

	return <main className="access-page container flex-grow-1">
			<div className="access-card card">
				<div className="py-3 text-center">
					<img src={previewUrl ?? photoUrl ?? avatarUrl} className="rounded-circle object-fit-cover" alt={previewUrl || photoUrl ? 'Your profile photo' : 'Your avatar'} width="80" height="80" />
					<div className="mt-2">
						<label htmlFor="profile-photo" className="btn btn-link link-secondary p-0">{selectedPhoto ? 'Change photo' : 'Upload photo'}</label>
						<input id="profile-photo" className="visually-hidden" type="file" accept="image/*" onClick={(event) => { event.currentTarget.value = '' }} onChange={selectPhoto} disabled={busy} />
						{selectedPhoto && <button type="button" className="btn btn-link link-secondary p-0 ms-3" disabled={busy} onClick={() => setSelectedPhoto(null)}>Remove</button>}
					</div>
					<p className="small text-muted mb-0">Optional · Images up to 10 MB</p>
				</div>
			<p className="text-muted mb-4">Your scorecard is ready, #{participant.number}. Add a nickname if you like, add a profile photo, or go straight to climbing.</p>

			<form onSubmit={(event) => void finish(event)}>
				<label className="form-label fw-semibold" htmlFor="nickname">Nickname <span className="fw-normal text-muted">(optional)</span></label>
				<input id="nickname" className="form-control form-control mb-4" maxLength={32} autoComplete="nickname" value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder={participant.name.split(' ')[0]} />
				{error && <p className="text-danger small" role="alert">{error}</p>}
				<button className="btn btn-primary w-100" type="submit" disabled={busy}>Continue to scorecard <i className="bi bi-arrow-right ms-1" aria-hidden="true" /></button>
			</form>
			<button className="btn btn-link text-dark w-100 mt-2" type="button" disabled={busy} onClick={() => void finish(undefined, true)}>Skip for now</button>
		</div>
	</main>
}
