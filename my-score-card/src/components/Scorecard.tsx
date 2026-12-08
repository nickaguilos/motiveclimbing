import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
	countResults,
	DEMO_COMPETITOR_ID,
	getLatestScore,
	isResultAllowed,
	problemLabel,
	resultOptionsForRound,
	type Result
} from '../lib/model'
import { useStore } from '../lib/store'

const resultText: Record<Result, string> = { top: 'Top', zone: 'Zone', 'no-send': 'No send' }

export function Scorecard() {
	const { data, submit } = useStore()
	const { round } = useParams<{ round: string }>()
	const participant = data.participants.find((item) => item.id === DEMO_COMPETITOR_ID)
	const roundId = round === 'finals' ? 'finals' : 'adult-qualification'
	const selectedRound = data.rounds.find((item) => item.id === roundId && item.audience === participant?.audience)
	const roundProblems = data.problems.filter((problem) => problem.roundId === selectedRound?.id)
	const [wall, setWall] = useState('A')
	const walls = [...new Set(roundProblems.map((problem) => problem.wall))]
	const selectedWall = walls.includes(wall) ? wall : walls[0]
	const visibleProblems = roundProblems.filter((problem) => problem.wall === selectedWall)
	const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null)
	const [modalOpen, setModalOpen] = useState(false)
	const selectedProblem = roundProblems.find((problem) => problem.id === selectedProblemId)
	const score =
		selectedProblem && participant
			? getLatestScore(data.scores, participant.id, selectedProblem.id)
			: undefined
	const counts =
		participant && selectedRound
			? countResults(
					data.scores,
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

	const onSubmit = (event: FormEvent) => {
		event.preventDefault()
		if (!participant || !selectedProblem) return
		const parsed = attempts.trim() === '' ? null : Number(attempts)
		if (parsed !== null && (!Number.isInteger(parsed) || parsed < 1)) {
			setMessage('Attempts must be a positive whole number, or left blank.')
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
		return <main className="container py-5">Demo scorecard unavailable.</main>

	return (
		<main className="container py-4 py-lg-5 flex-grow-1">
			<div className="row g-4 g-xl-5 p-4 align-items-start">
				<header className="">
					<h1 className="">My scorecard</h1>
					<img src="" className="rounded-circle" alt="User avatar" width="100" height="100" />
				</header>
				<div className="problem-grid-card card py-3 border-0 shadow">
					<div className="d-flex align-items-center justify-content-between gap-2 mb-3">
						<h2 className="section-title mb-0">{selectedRound.name}</h2>
						<span
							className={`badge ${selectedRound.open ? 'text-bg-success' : 'text-bg-secondary'}`}
						>
							{selectedRound.open ? 'Open' : 'Closed'}
						</span>
					</div>
					<div className="wall-segmented mb-3" role="group" aria-label="Walls">
						{walls.map((item) => (
							<button
								key={item}
								type="button"
								aria-pressed={selectedWall === item}
								className={`btn wall-button ${selectedWall === item ? 'selected' : ''}`}
								onClick={() => {
									setWall(item)
									setSelectedProblemId(null)
								}}
							>
								{item === 'Kids' || item === 'Finals' ? item : `Wall ${item}`}
							</button>
						))}
					</div>
					<div className="problem-grid" aria-label="Problems">
						{visibleProblems.map((problem) => {
							const current = getLatestScore(data.scores, participant.id, problem.id)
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
												? `${resultText[current.result]} · ${current.status}`
												: 'Unrecorded'}
									</span>
								</button>
							)
						})}
					</div>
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
							<span>Awaiting review</span>
							<strong>{counts?.pending ?? 0}</strong>
						</div>
					</div>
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
									setWall(problem.wall)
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
