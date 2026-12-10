import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
	countResults,
	getLatestScore,
	isResultAllowed,
	problemLabel,
	resultOptionsForRound,
	type Result
} from '../lib/model'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { useRemoteScores } from '../lib/remoteScores'
import { supabase } from '../lib/supabase'

const resultText: Record<Result, string> = { top: 'Top', zone: 'Zone', 'no-send': 'No send' }

export function Scorecard() {
	const { data, submit } = useStore()
	const { mode, participant, profile, avatarUrl, photoUrl } = useAuth()
	const remoteScores = useRemoteScores(mode === 'supabase' ? participant?.id ?? null : null)
	const [remoteRounds, setRemoteRounds] = useState<Record<string, boolean>>({})
	useEffect(() => {
		const client = supabase
		if (mode !== 'supabase' || !client) return
		const refresh = async () => {
			const { data: rows } = await client.from('round_state').select('id, open')
			if (rows) setRemoteRounds(Object.fromEntries(rows.map((item) => [item.id, item.open])))
		}
		void refresh()
		const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
		document.addEventListener('visibilitychange', onVisible)
		return () => document.removeEventListener('visibilitychange', onVisible)
	}, [mode])
	const { round } = useParams<{ round: string }>()
	const roundId = participant?.audience === 'kids' ? 'kids' : round === 'finals' ? 'finals' : 'adult-qualification'
	const localRound = data.rounds.find((item) => item.id === roundId && item.audience === participant?.audience)
	const selectedRound = localRound && mode === 'supabase' && remoteRounds[roundId] !== undefined
		? { ...localRound, open: remoteRounds[roundId] }
		: localRound
	const roundProblems = data.problems.filter((problem) => problem.roundId === selectedRound?.id)
	const scores = mode === 'demo' ? data.scores : remoteScores.scores
	const walls = [...new Set(roundProblems.map((problem) => problem.wall))]
	const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null)
	const [modalOpen, setModalOpen] = useState(false)
	const selectedProblem = roundProblems.find((problem) => problem.id === selectedProblemId)
	const score =
		selectedProblem && participant
			? getLatestScore(scores, participant.id, selectedProblem.id)
			: undefined
	const counts =
		participant && selectedRound
			? countResults(
					scores,
					participant.id,
					roundProblems.map((problem) => problem.id),
					selectedRound.id
				)
			: null
	const [result, setResult] = useState<Result>('top')
	const [attempts, setAttempts] = useState('')
	const [message, setMessage] = useState('')

	useEffect(() => {
		setResult(
			score && selectedRound && isResultAllowed(selectedRound.id, score.result)
				? score.result
				: 'top'
		)
		setAttempts(score?.attempts?.toString() ?? '')
	}, [score?.id, score?.result, score?.attempts, selectedRound?.id])
	useEffect(() => {
		setMessage('')
	}, [participant?.id, selectedProblem?.id])

	useEffect(() => {
		if (!modalOpen) return
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setModalOpen(false)
		}
		document.addEventListener('keydown', closeOnEscape)
		document.body.classList.add('modal-open')
		return () => {
			document.removeEventListener('keydown', closeOnEscape)
			document.body.classList.remove('modal-open')
		}
	}, [modalOpen])

	const onSubmit = async (event: FormEvent) => {
		event.preventDefault()
		if (!participant || !selectedProblem) return
		const parsed = attempts.trim() === '' ? null : Number(attempts)
		if (parsed !== null && (!Number.isInteger(parsed) || parsed < 1)) {
			setMessage('Attempts must be a positive whole number, or left blank.')
			return
		}
		if (mode === 'supabase') {
			try {
				await remoteScores.submit({
					problemId: selectedProblem.id,
					result,
					attempts: parsed,
				})
				setMessage('Saved on this phone. It will send when connected.')
			} catch {
				setMessage('Could not save this result on your phone. Please try again.')
			}
			return
		}
		const saved = submit({
			participantId: participant.id,
			problemId: selectedProblem.id,
			result,
			attempts: parsed
		})
		setMessage(
			saved
				? 'Submitted for organizer verification.'
				: 'This submission is unavailable. Check in and open the round first.'
		)
	}

	if (!participant || !selectedRound)
		return <main className="container py-5">Scorecard unavailable.</main>
	const displayName = profile?.nickname || participant.name.split(' ')[0]

	return (
		<main className="container py-4 py-lg-5 flex-grow-1">
			<div className="row g-4 g-xl-5 p-4 align-items-start">
				<header className="text-center">
					<img src={photoUrl ?? avatarUrl} className="rounded-circle object-fit-cover" alt={photoUrl ? 'Your profile photo' : 'Your avatar'} width="100" height="100" />
					<h1>{displayName}'s Scorecard</h1>

					<div className="d-flex align-items-center justify-content-between flex-column gap-2 mb-3">
						<h2 className="section-title mb-0">{selectedRound.name}</h2>
						<span
							className={`badge ${selectedRound.open ? 'text-bg-success' : 'text-bg-secondary'}`}
						>
							{selectedRound.open ? 'Open' : 'Closed'}
						</span>
					</div>
				</header>
				<div className="stat-grid my-4">
						<div className="stat-card">
							<span>Verified tops</span>
							<strong>
								{counts?.tops ?? 0}
								<small> / {roundProblems.length}</small>
							</strong>
						</div>
						<div className="stat-card">
							<span>
								{selectedRound.id === 'adult-qualification'
									? 'Verified entries'
									: 'Verified zones'}
							</span>
							<strong>
								{selectedRound.id === 'adult-qualification'
									? (counts?.recorded ?? 0)
									: (counts?.zones ?? 0)}
							</strong>
						</div>
						<div className="stat-card">
							<span>{mode === 'supabase' ? 'Pending or unsent' : 'Awaiting review'}</span>
							<strong>{counts?.pending ?? 0}</strong>
						</div>
					</div>
				<div className="problem-grid-card card py-3 border-0 shadow">
					{mode === 'supabase' && (remoteScores.queuedCount > 0 || remoteScores.error) && (
						<div className="alert alert-warning mx-3" role="status">
							<div className="d-flex align-items-center justify-content-between gap-3">
								<span>{remoteScores.queuedCount} result{remoteScores.queuedCount === 1 ? '' : 's'} saved on this phone, waiting to send.</span>
								<button type="button" className="btn btn-outline-dark btn-sm" onClick={() => void remoteScores.retry()}>Retry</button>
							</div>
							{remoteScores.error && <p className="small mb-0 mt-2">{remoteScores.error}</p>}
						</div>
					)}
					{walls.map((wall) => (
						<section className="wall-section" aria-label={walls.length > 1 ? `Wall ${wall}` : 'Problems'} key={wall}>
							{walls.length > 1 && <h2 className="wall-heading">Wall {wall}</h2>}
							<div className="problem-grid">
								{roundProblems.filter((problem) => problem.wall === wall).map((problem) => {
									const current = getLatestScore(scores, participant.id, problem.id)
									const invalidZone =
										current?.result === 'zone' &&
										!isResultAllowed(problem.roundId, current.result)
									return (
										<button
											key={problem.id}
											type="button"
											onClick={() => { setSelectedProblemId(problem.id); setModalOpen(true) }}
											className={`problem-tile ${selectedProblem?.id === problem.id ? 'selected' : ''}`}
											aria-pressed={selectedProblem?.id === problem.id}
										>
											<span className="problem-number">
												{String(problem.number).padStart(2, '0')}
											</span>
											<span className={`problem-state ${current?.status ?? 'empty'}`}>
												{invalidZone
													? 'Needs correction'
													: current
														? `${resultText[current.result]} · ${mode === 'supabase' && remoteScores.queuedProblemIds.has(problem.id) ? 'saved on phone' : current.status}`
														: 'Unrecorded'}
											</span>
										</button>
									)
								})}
							</div>
						</section>
					))}
				</div>
			</div>
			{modalOpen && selectedProblem && (
				<div className="score-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false) }}>
					<div className="score-modal" role="dialog" aria-modal="true" aria-labelledby="record-heading">
						<button type="button" className="score-modal-close" aria-label="Close result form" onClick={() => setModalOpen(false)}><i className="bi bi-x-lg" /></button>
						<section className="record-panel shadow-lg" aria-labelledby="record-heading">
						<div className="d-flex align-items-start justify-content-between gap-3 mb-4">
							<div>
								<h2 id="record-heading" className="h3 mb-1">
									Record a result
								</h2>
								<p className="text-muted mb-0 small">
									Submissions wait for organizer verification.
								</p>
							</div>
						</div>
							{mode === 'supabase' && <div className="alert alert-info small">Results are saved on this phone first and sent to the organizer when connected. Sent results wait for verification.</div>}
							{/* <div className="mb-4">
							<div className="small text-muted">
								Demo climber · #{participant.number}
							</div>
							<strong>{participant.name}</strong>
							<div className="d-flex align-items-center gap-2 mt-1 small">
								<span className="text-muted">{participant.category}</span>
								<span
									className={`status-chip ${participant.checkedIn ? 'checked' : ''}`}
								>
									{participant.checkedIn ? 'Checked in' : 'Not checked in'}
								</span>
							</div>
						</div> */}
						{selectedRound.id === 'finals' && !selectedRound.open && (
							<div className="alert alert-info" role="status">
								Finals are not open yet. Submissions will be available when organizers open the round.
							</div>
						)}
						<label className="form-label fw-semibold" htmlFor="record-problem">
							Problem
						</label>
						<select
							id="record-problem"
							className="form-select mb-4"
							value={selectedProblem?.id ?? ''}
							onChange={(event) => {
								const problem = roundProblems.find(
									(item) => item.id === event.target.value
								)
								if (problem) {
									setSelectedProblemId(problem.id)
								}
							}}
						>
							{roundProblems.map((problem) => (
								<option key={problem.id} value={problem.id}>
									{problemLabel(problem)}
								</option>
							))}
						</select>
						{/* {legacyZone && (
							<div className="alert alert-warning small">
								An older zone result is saved for this qualification problem. Zones
								no longer apply here. Resubmit a valid result or ask an organizer to
								correct it.
							</div>
						)}
						{score && !legacyZone && (
							<div
								className={`alert ${score.status === 'verified' ? 'alert-success' : 'alert-warning'} small`}
							>
								Current result: <strong>{resultText[score.result]}</strong> ·{' '}
								{score.status}. A new submission returns it to pending review.
							</div>
						)} */}
						<form onSubmit={onSubmit}>
							<fieldset
								disabled={
									!participant.checkedIn ||
									!selectedRound.open ||
									!selectedProblem
								}
							>
								<legend className="form-label fw-semibold fs-6">Result</legend>
								<div className="result-options mb-4">
									{resultOptionsForRound(selectedRound.id).map((item) => (
										<label
											key={item}
											className={`result-option ${result === item ? 'selected' : ''}`}
										>
											<input
												type="radio"
												name="result"
												value={item}
												checked={result === item}
												onChange={() => setResult(item)}
											/>
											<span className={`result-dot ${item}`} />
											<span>{resultText[item]}</span>
										</label>
									))}
								</div>
								<label className="form-label fw-semibold" htmlFor="attempts">
									Attempts{' '}
									<span className="text-muted fw-normal">(optional)</span>
								</label>
								<input
									id="attempts"
									className="form-control mb-2"
									type="number"
									inputMode="numeric"
									min="1"
									step="1"
									placeholder="Leave blank if not tracked"
									value={attempts}
									onChange={(event) => setAttempts(event.target.value)}
								/>
								<p className="form-text mb-4">
									Captured for review only. Official attempt rules are still being
									decided.
								</p>
								<button
									className="btn btn-primary w-100 py-3 fw-semibold"
									type="submit"
								>
									Submit for verification <i className="bi bi-arrow-right ms-1" />
								</button>
							</fieldset>
						</form>
						{!participant.checkedIn && (
							<p className="small mt-3 mb-0">
								Organizer check-in is required before submitting.
							</p>
						)}
						{!selectedRound.open && selectedRound.id !== 'finals' && (
							<p className="small mt-3 mb-0">This round is closed to submissions.</p>
						)}
						{message && (
							<p className="small fw-semibold mt-3 mb-0" role="status">
								{message}
							</p>
						)}
						<div className="rule-note mt-4">
							<i className="bi bi-shield-check me-2" />
							Only verified entries count in the totals. Rankings and finalist cutoffs
							await the official rules.
						</div>
					</section>
					</div>
				</div>
			)}
		</main>
	)
}
