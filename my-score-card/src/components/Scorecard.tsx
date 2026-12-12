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
import type { FinalsManualMark } from '../lib/model'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { useRemoteScores } from '../lib/remoteScores'
import { supabase } from '../lib/supabase'
import { finalsManualMarkFromRow, finalsProblemResult, finalsProblemPoints, type FinalsManualMarkRow } from '../lib/finals'

const resultText: Record<Result, string> = { top: 'Top', zone: 'Zone', 'no-send': 'No send' }

export function Scorecard() {
	const { data, submit } = useStore()
	const { mode, participant, profile, avatarUrl, photoUrl } = useAuth()
	const remoteScores = useRemoteScores(mode === 'supabase' ? participant?.id ?? null : null)
	const [remoteRounds, setRemoteRounds] = useState<Record<string, boolean>>({})
	const [remoteFinalsMarks, setRemoteFinalsMarks] = useState<FinalsManualMark[]>([])
	const [finalsMarksError, setFinalsMarksError] = useState(false)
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
	useEffect(() => {
		if (mode !== 'supabase' || !participant || !supabase || participant.audience !== 'adult') return
		let active = true
		const refresh = async () => {
			const { data: rows, error } = await supabase!.rpc('my_finals_marks')
			if (!active) return
			if (error) setFinalsMarksError(true)
			else {
				setRemoteFinalsMarks(((rows ?? []) as FinalsManualMarkRow[]).map(finalsManualMarkFromRow))
				setFinalsMarksError(false)
			}
		}
		void refresh()
		const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
		const interval = window.setInterval(onVisible, 30_000)
		document.addEventListener('visibilitychange', onVisible)
		return () => { active = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
	}, [mode, participant?.id])
	const { round } = useParams<{ round: string }>()
	const roundId = participant?.audience === 'kids' ? 'kids' : round === 'finals' ? 'finals' : 'adult-qualification'
	const localRound = data.rounds.find((item) => item.id === roundId && item.audience === participant?.audience)
	const selectedRound = localRound && mode === 'supabase' && remoteRounds[roundId] !== undefined
		? { ...localRound, open: remoteRounds[roundId] }
		: localRound
	const roundProblems = data.problems.filter((problem) => problem.roundId === selectedRound?.id)
	const scores = mode === 'demo' ? data.scores : remoteScores.scores
	const finalsMarks = mode === 'demo' ? data.finalsMarks : remoteFinalsMarks
	const finalsHistory = mode === 'demo' ? data.scores : remoteScores.history
	const finalsProblemMarks = selectedRound?.id === 'finals' && participant
		? roundProblems.map((problem) => finalsProblemResult(finalsHistory, participant.id, problem.id, finalsMarks))
		: []
	const walls = [...new Set(roundProblems.map((problem) => problem.wall))]
	const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null)
	const [modalOpen, setModalOpen] = useState(false)
	const selectedProblem = roundProblems.find((problem) => problem.id === selectedProblemId)
	const score =
		selectedProblem && participant
			? getLatestScore(scores, participant.id, selectedProblem.id)
			: undefined
	const selectedManualMark = finalsMarks.find((mark) => mark.competitorId === participant?.id && mark.problemId === selectedProblem?.id)
	const basicCounts =
		participant && selectedRound
			? countResults(
					mode === 'supabase' ? remoteScores.recordedScores : scores,
					participant.id,
					roundProblems.map((problem) => problem.id),
					selectedRound.id
				)
			: null
	const counts = selectedRound?.id === 'finals' && basicCounts
		? {
			...basicCounts,
			tops: finalsProblemMarks.filter((mark) => mark.result === 'top').length,
			zones: finalsProblemMarks.filter((mark) => mark.result === 'zone').length,
			recorded: finalsProblemMarks.filter((mark) => mark.result !== null).length,
		}
		: basicCounts
	const [result, setResult] = useState<Result | null>(null)
	const [message, setMessage] = useState('')

	useEffect(() => {
		if (modalOpen) setResult(null)
	}, [modalOpen, selectedProblem?.id])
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
		if (!result) {
			setMessage('Choose a result for this attempt.')
			return
		}
		if (mode === 'supabase') {
			try {
				await remoteScores.submit({
					problemId: selectedProblem.id,
					result,
				})
				setMessage(result === 'no-send'
					? 'No send saved. Rejoin the line and wait to be called again. It will count when sent.'
					: 'Saved on this phone. It will count when sent.')
				setResult(null)
			} catch (cause) {
				setMessage(cause instanceof Error ? cause.message : 'Could not save this result on your phone. Please try again.')
			}
			return
		}
		const saved = submit({
			participantId: participant.id,
			problemId: selectedProblem.id,
			result
		})
		setMessage(
			saved
				? result === 'no-send'
					? 'No send recorded. Rejoin the line and wait to be called again.'
					: 'Result recorded.'
				: 'This result is unavailable. Check in, open the round, or ask the organizer if it was settled.'
		)
		if (saved) setResult(null)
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
						<span>Recorded tops</span>
							<strong>
								{counts?.tops ?? 0}
								<small> / {roundProblems.length}</small>
							</strong>
						</div>
						<div className="stat-card">
							<span>
								{selectedRound.id === 'adult-qualification'
									? 'Recorded entries'
									: 'Recorded zones'}
							</span>
							<strong>
								{selectedRound.id === 'adult-qualification'
									? (counts?.recorded ?? 0)
									: (counts?.zones ?? 0)}
							</strong>
						</div>
						<div className="stat-card">
							<span>Waiting to sync</span>
							<strong>{mode === 'supabase' ? remoteScores.queuedProblemIds.size : counts?.pending ?? 0}</strong>
						</div>
					{selectedRound.id === 'finals' && <div className="stat-card">
						<span>Finals points</span>
						<strong>{finalsProblemMarks.reduce((total, mark) => total + finalsProblemPoints(mark.result), 0)}</strong>
					</div>}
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
									const best = selectedRound.id === 'finals' ? finalsProblemResult(finalsHistory, participant.id, problem.id, finalsMarks) : null
									const organizerMark = finalsMarks.some((mark) => mark.competitorId === participant.id && mark.problemId === problem.id)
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
												{organizerMark && best?.result ? `${resultText[best.result]} · organizer entered` : invalidZone
													? 'Needs correction'
													: current
														? `${best?.result ? resultText[best.result] : resultText[current.result]} · ${mode === 'supabase' && remoteScores.queuedProblemIds.has(problem.id) ? 'saved on phone' : current.organizerLocked ? 'organizer settled' : current.status === 'verified' ? 'recorded' : current.status}`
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
							</div>
						</div>

						{!selectedRound.open && (
							<div className="alert alert-info" role="status">
								{selectedRound.id === 'finals'
									? 'Finals are not open yet. Submissions will be available when organizers open the round.'
									: 'This round is closed. Ask an organizer to reopen it before recording a result.'}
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
						{score && !score.organizerLocked && <div className="alert alert-info small">Current result: <strong>{resultText[score.result]}</strong> · {mode === 'supabase' && remoteScores.queuedProblemIds.has(score.problemId) ? 'waiting to sync' : score.status === 'verified' ? 'recorded' : score.status}.</div>}
						{score?.organizerLocked && <div className="alert alert-info small">An organizer settled this result. Ask the desk if it needs another change.</div>}
						{selectedManualMark && <div className="alert alert-info small">An organizer entered {resultText[selectedManualMark.result]} for this problem. Ask the desk to change it.</div>}
						{selectedRound.id === 'finals' && finalsMarksError && <div className="alert alert-warning small">Could not refresh organizer Finals scores. Reopen the page when connected.</div>}
						<form onSubmit={onSubmit}>
							<fieldset
								disabled={
									!selectedRound.open ||
									score?.organizerLocked ||
									Boolean(selectedManualMark) ||
									!selectedProblem
								}
							>
								<legend className="form-label fw-semibold fs-6">Result</legend>
								<div className="result-options mb-3">
									{(['top', 'no-send', 'zone'] as Result[]).filter((item) => resultOptionsForRound(selectedRound.id).includes(item)).map((item) => (
										<label
											key={item}
											className={`result-option ${item} ${result === item ? 'selected' : ''}`}
										>
											<input
												type="radio"
												name="result"
												value={item}
												checked={result === item}
												onChange={() => { setResult(item); setMessage('') }}
											/>
											<i className={`bi bi-${item === 'top' ? 'check-lg' : item === 'no-send' ? 'x-lg' : 'dash-lg'}`} aria-hidden="true" />
											<span className="result-option-label">{resultText[item]}</span>
										</label>
									))}
								</div>
								<p className="form-text mb-4">
									One attempt when your name is called. After a No send, rejoin the line and wait to be called again.
								</p>
								<button
									className="btn btn-primary w-100 py-3 fw-semibold"
									type="submit"
									disabled={!result}
								>
									Record result <i className="bi bi-arrow-right ms-1" />
								</button>
							</fieldset>
						</form>
						{message && (
							<p className="small fw-semibold mt-3 mb-0" role="status">
								{message}
							</p>
						)}
						{mode === 'supabase' && <p className="text-center text-muted"><small>Results are saved on this phone first. They count as soon as they reach the server.</small></p>}
					</section>
					</div>
				</div>
			)}
		</main>
	)
}
