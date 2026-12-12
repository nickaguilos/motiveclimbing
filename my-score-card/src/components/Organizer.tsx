import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { downloadCsv } from '../lib/csv'
import {
	countResults,
	isResultAllowed,
	problemLabel,
	resultOptionsForRound,
	type Result,
	type RoundId,
	type Score,
} from '../lib/model'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useOrganizerRemote } from '../lib/organizerRemote'
import { calculateRunningTallies } from '../lib/tally'
import { calculateFinalsTallies, type FinalsScoreEntry } from '../lib/finals'
import { adultCategories, isAdultCategory, kidsCategory } from '../lib/categories'
import { EntryQr } from './EntryQr'
import { FinalsEntry } from './FinalsEntry'

export const organizerSections = [
	{ id: 'overview', label: 'Overview', icon: 'speedometer2' },
	{ id: 'check-in', label: 'Check-in', icon: 'person-check' },
	{ id: 'entry', label: 'Entry QR', icon: 'qr-code' },
	{ id: 'results', label: 'Results', icon: 'table' },
	{ id: 'finals', label: 'Finals scoring', icon: 'star' },
	{ id: 'rounds', label: 'Rounds', icon: 'toggles' },
] as const
type OrganizerSection = (typeof organizerSections)[number]['id']

export function Organizer() {
	const navigate = useNavigate()
	const { section } = useParams<{ section: string }>()
	const { mode } = useAuth()
	const {
		data: demoData,
		recordResult,
		reject,
		correct,
		checkIn,
		setCategory,
		addParticipant,
		setRoundOpen,
		setProblemPoints,
		setFinalsMarks,
		reset,
	} = useStore()
	const remote = useOrganizerRemote(mode === 'supabase')
	const data = mode === 'supabase' ? remote.data : demoData
	const tallies = mode === 'supabase' ? remote.tallies : calculateRunningTallies(demoData)
	const finalsTallies = mode === 'supabase' ? remote.finalsTallies : calculateFinalsTallies(demoData, demoData.scores)
	const finalsMarks = mode === 'supabase' ? remote.finalsMarks : demoData.finalsMarks
	const validSection = organizerSections.some((item) => item.id === section)
	const tab = section as OrganizerSection
	const [search, setSearch] = useState('')
	const [filter, setFilter] = useState('all')
	const [correction, setCorrection] = useState<Score | null>(null)
	const [correctResult, setCorrectResult] = useState<Result>('top')
	const [reason, setReason] = useState('')
	const [formError, setFormError] = useState('')
	const [manualOpen, setManualOpen] = useState(false)
	const [manualParticipantId, setManualParticipantId] = useState('')
	const [manualProblemId, setManualProblemId] = useState('')
	const [manualResult, setManualResult] = useState<Result>('top')
	const [manualRequestId, setManualRequestId] = useState('')
	const [manualError, setManualError] = useState('')
	const [manualMessage, setManualMessage] = useState('')
	const [manualSaving, setManualSaving] = useState(false)
	const [newName, setNewName] = useState('')
	const [newNumber, setNewNumber] = useState('')
	const [newCategory, setNewCategory] = useState('')
	const [newAudience, setNewAudience] = useState<'adult' | 'kids'>('adult')
	const [walkInAccount, setWalkInAccount] = useState<{ number: string; pin: string } | null>(null)
	useEffect(() => { setWalkInAccount(null) }, [section])
	const [pointsRoundId, setPointsRoundId] = useState<RoundId>(
		'adult-qualification',
	)
	const [pointDraft, setPointDraft] = useState<Record<string, string>>(() =>
		Object.fromEntries(
			data.problems.map((problem) => [
				problem.id,
				mode === 'demo' ? problem.points?.toString() ?? '' : '',
			]),
		),
	)
	const [pointsError, setPointsError] = useState('')
	const [pointsMessage, setPointsMessage] = useState('')
	const [pointsLoading, setPointsLoading] = useState(mode === 'supabase')
	const [pointsSaving, setPointsSaving] = useState(false)
	const [remotePointsReady, setRemotePointsReady] = useState(mode === 'demo')
	const [remotePointBaseline, setRemotePointBaseline] = useState<Record<string, number | null>>({})
	const selectedPointsRound = data.rounds.find(
		(round) => round.id === pointsRoundId,
	)
	const pointProblems = data.problems.filter(
		(problem) => problem.roundId === pointsRoundId,
	)
	const pointWalls = [
		...new Set(pointProblems.map((problem) => problem.wall)),
	]

	useEffect(() => {
		if (mode !== 'demo') return
		setPointDraft(
			Object.fromEntries(
				data.problems.map((problem) => [
					problem.id,
					problem.points?.toString() ?? '',
				]),
			),
		)
	}, [data.problems, mode])

	const loadRemotePoints = async () => {
		if (!supabase) return
		setPointsLoading(true)
		setPointsError('')
		try {
			const { data: rows, error } = await supabase.rpc('read_problem_points')
			if (error) throw error
			const saved = new Map(
				((rows ?? []) as { problem_id: string; points: number }[])
					.map((row) => [row.problem_id, row.points]),
			)
			const localPointsAvailable = saved.size === 0 && demoData.problems.some(
				(problem) => problem.points !== null,
			)
			setRemotePointBaseline(Object.fromEntries(data.problems.map((problem) => [
				problem.id,
				saved.get(problem.id) ?? null,
			])))
			setPointDraft(Object.fromEntries(data.problems.map((problem) => [
				problem.id,
				saved.has(problem.id)
					? String(saved.get(problem.id))
					: localPointsAvailable ? demoData.problems.find((item) => item.id === problem.id)?.points?.toString() ?? '' : '',
			])))
			setPointsMessage(localPointsAvailable
				? 'Found points saved on this device. Select each round and press Save to share them.'
				: '')
			setRemotePointsReady(true)
		} catch {
			setRemotePointsReady(false)
			setPointsError('Could not load points from Supabase. Try Refresh.')
		} finally {
			setPointsLoading(false)
		}
	}

	useEffect(() => {
		if (mode === 'supabase') void loadRemotePoints()
	}, [mode])
	const rejectedCount = data.scores.filter((score) => score.status === 'rejected').length
	const checkedIn = data.participants.filter(
		(participant) => participant.checkedIn,
	).length
	const participants = data.participants.filter((item) =>
		`${item.name} ${item.number} ${item.category}`
			.toLowerCase()
			.includes(search.toLowerCase()),
	)
	const resultParticipants = data.participants.filter(
		(item) => !['111', '311'].includes(item.number) &&
			(filter === 'all' || item.audience === filter),
	)
	const person = (id: string) =>
		data.participants.find((item) => item.id === id)
	const problem = (id: string) => data.problems.find((item) => item.id === id)
	const manualParticipants = data.participants.filter((item) => !['111', '311'].includes(item.number))
	const manualParticipant = manualParticipants.find((item) => item.id === manualParticipantId)
	const manualProblem = data.problems.find((item) => item.id === manualProblemId)
	const manualCurrent = data.scores.find((item) =>
		item.participantId === manualParticipantId && item.problemId === manualProblemId,
	)
	const manuallyScoredFinal = finalsMarks.some((item) =>
		item.competitorId === manualParticipantId && item.problemId === manualProblemId,
	)
	const recordedCount = data.scores.filter((score) => {
		const route = problem(score.problemId)
		return (
			score.status === 'verified' &&
			route &&
			isResultAllowed(route.roundId, score.result)
		)
	}).length

	const openCorrection = (score: Score) => {
		setCorrection(score)
		setCorrectResult(
			isResultAllowed(
				problem(score.problemId)?.roundId ?? 'adult-qualification',
				score.result,
			)
				? score.result
				: 'top',
		)
		setReason('')
		setFormError('')
	}
	const openManualResult = () => {
		setManualParticipantId('')
		setManualProblemId('')
		setManualResult('top')
		setManualRequestId(crypto.randomUUID())
		setManualError('')
		setManualMessage('')
		setManualOpen(true)
	}
	const saveManualResult = async (event: FormEvent) => {
		event.preventDefault()
		if (!manualParticipant || !manualProblem || !manualRequestId ||
			manualParticipant.audience !== data.rounds.find((item) => item.id === manualProblem.roundId)?.audience ||
			!isResultAllowed(manualProblem.roundId, manualResult) || manualCurrent?.organizerLocked || manuallyScoredFinal) {
			setManualError('Select a competitor, problem, and allowed result. Change a settled Finals score in Finals scoring.')
			return
		}
		setManualSaving(true)
		setManualError('')
		try {
			if (mode === 'supabase') {
				await remote.recordResult(manualRequestId, manualParticipant.id, manualProblem.id, manualResult)
			} else if (!recordResult(manualRequestId, {
				participantId: manualParticipant.id,
				problemId: manualProblem.id,
				result: manualResult,
			})) {
				throw new Error('Could not record this result.')
			}
			setManualMessage(`Recorded ${manualResult === 'no-send' ? 'No send' : manualResult === 'zone' ? 'Zone' : 'Top'} for #${manualParticipant.number} on ${problemLabel(manualProblem)}.`)
			setManualOpen(false)
		} catch (cause) {
			setManualError(cause instanceof Error ? cause.message : 'Could not record this result. Please try again.')
		} finally {
			setManualSaving(false)
		}
	}
	const saveFinalsScores = async (competitorId: string, entries: FinalsScoreEntry[]) => {
		if (mode === 'supabase') {
			await remote.saveFinalsMarks(competitorId, entries)
			return
		}
		if (!setFinalsMarks(competitorId, entries.filter((entry) => entry.result !== null).map((entry) => ({
			competitorId,
			problemId: entry.problemId,
			result: entry.result!,
			topTries: entry.topTries,
			zoneTries: entry.zoneTries,
		})))) throw new Error('Could not save Finals scores.')
	}
	const saveCorrection = async (event: FormEvent) => {
		event.preventDefault()
		if (!correction) return
		if (reason.trim().length < 3) {
			setFormError('Add a reason for the audit history.')
			return
		}
		if (mode === 'supabase') {
			try {
				await remote.correct(correction.id, correctResult, 1, reason)
				setCorrection(null)
			} catch {
				setFormError('Could not save the correction. Check the organizer message and try again.')
			}
		} else {
			correct(correction.id, correctResult, 1, reason)
			setCorrection(null)
		}
	}
	const rejectCorrection = async () => {
		if (!correction) return
		if (reason.trim().length < 3) {
			setFormError('Add a reason for the audit history.')
			return
		}
		if (mode === 'supabase') {
			try {
				await remote.reject(correction.id, reason)
				setCorrection(null)
			} catch {
				setFormError('Could not reject this result. Check the organizer message and try again.')
			}
		} else {
			reject(correction.id, reason)
			setCorrection(null)
		}
	}
	const addWalkIn = async (event: FormEvent) => {
		event.preventDefault()
		setWalkInAccount(null)
		if (newAudience === 'adult' ? !isAdultCategory(newCategory) : newCategory !== kidsCategory) {
			setFormError('Choose a category for this competitor.')
			return
		}
		if (mode === 'supabase') {
			try {
				setWalkInAccount(await remote.addWalkIn(newName, newNumber, newCategory, newAudience))
			} catch {
				setFormError('Could not add this competitor. Check the number and try again.')
				return
			}
		} else if (!addParticipant(newName, newNumber, newCategory, newAudience)) {
			setFormError('Enter all fields and use a unique competitor number.')
			return
		}
		setNewName('')
		setNewNumber('')
		setNewCategory('')
		setFormError('')
	}
	const openSection = (next: OrganizerSection) => {
		setFormError('')
		setWalkInAccount(null)
		navigate(`/organizer/${next}`)
	}
	const savePoints = async (event: FormEvent) => {
		event.preventDefault()
		setPointsError('')
		setPointsMessage('')
		const values: Record<string, number | null> = {}
		for (const problem of pointProblems) {
			const raw = pointDraft[problem.id]?.trim() ?? ''
			const value = raw === '' ? null : Number(raw)
			if (value !== null && (!Number.isFinite(value) || value < 0)) {
				setPointsError(
					`Enter a valid nonnegative number for ${problemLabel(problem)}.`,
				)
				return
			}
			values[problem.id] = value
		}
		if (mode === 'supabase') {
			if (!supabase || !remotePointsReady) {
				setPointsError('Load points from Supabase before saving.')
				return
			}
			const changes = Object.fromEntries(Object.entries(values).filter(
				([problemId, value]) => value !== (remotePointBaseline[problemId] ?? null),
			))
			if (Object.keys(changes).length === 0) {
				setPointsMessage('No point changes to save.')
				return
			}
			setPointsSaving(true)
			try {
				const { error } = await supabase.rpc('save_problem_points', {
					p_round_id: pointsRoundId,
					p_points: changes,
				})
				if (error) throw error
				setRemotePointBaseline((current) => ({ ...current, ...changes }))
				setPointsMessage(`${selectedPointsRound?.name ?? 'Round'} points saved to Supabase.`)
				void remote.refresh()
			} catch {
				setPointsError('Could not save points to Supabase. Check your connection and try again.')
			} finally {
				setPointsSaving(false)
			}
			return
		}
		if (!setProblemPoints(pointsRoundId, values)) {
			setPointsError('Could not save these points. Please try again.')
			return
		}
		setPointsMessage(
			`${selectedPointsRound?.name ?? 'Round'} points saved on this device.`,
		)
	}

	if (!validSection) return <Navigate to="/organizer/overview" replace />

	return (
		<main className="container py-4 py-lg-5 flex-grow-1">
			<div className="d-flex flex-column flex-md-row align-items-md-end justify-content-between gap-3 mb-4">
				<div>
					<h1 className="mb-1">Organizer desk</h1>
					<p className="intro mb-0">
						Slopers &amp; Sleighbells · December 12, 2026
					</p>
				</div>
				<button
					className="btn btn-outline-dark align-self-start align-self-md-end"
					onClick={() => downloadCsv(mode === 'supabase' ? { ...data, scores: remote.scoreLog, finalsMarks: remote.finalsMarks } : data, mode === 'supabase' ? 'slopers-sleighbells-results.csv' : undefined)}
				>
					<i className="bi bi-download me-2" />
					Export CSV
				</button>
			</div>
			{mode === 'supabase' && <div className="d-flex align-items-center justify-content-between gap-3 mb-3">
				<span className="small text-muted">{remote.loading ? 'Loading organizer data…' : 'Organizer data is shared through Supabase.'}</span>
				<button type="button" className="btn btn-outline-dark btn-sm" onClick={() => void remote.refresh()} disabled={remote.loading || remote.busy}>Refresh</button>
			</div>}
			{mode === 'supabase' && remote.error && <p className="alert alert-danger" role="alert">{remote.error}</p>}
			{tab === 'entry' && <EntryQr />}

			{tab === 'overview' && (
				<>
					<div className="row g-3 mb-4">
						<div className="col-6 col-lg-3">
							<Metric
								label="Registered"
								value={data.participants.length}
								icon="people"
							/>
						</div>
						<div className="col-6 col-lg-3">
							<Metric
								label="Checked in"
								value={checkedIn}
								icon="person-check"
							/>
						</div>
						<div className="col-6 col-lg-3">
							<Metric
								label="Recorded entries"
								value={recordedCount}
								icon="check2-circle"
							/>
						</div>
						<div className="col-6 col-lg-3">
							<Metric
								label="Rejected entries"
								value={rejectedCount}
								icon="exclamation-circle"
							/>
						</div>
					</div>
					<div className="row g-4">
						<div className="col-lg-7">
							<section className="content-card h-100">
								<div className="section-heading">
									<h2>Round status</h2>
									<button
										className="btn btn-link btn-sm"
										onClick={() => openSection('rounds')}
									>
										Manage rounds{' '}
										<i className="bi bi-arrow-right" />
									</button>
								</div>
								{data.rounds.map((round) => (
									<div className="list-row" key={round.id}>
										<div>
											<strong>{round.name}</strong>
											<div className="small text-muted">
												{
													data.problems.filter(
														(item) =>
															item.roundId ===
															round.id,
													).length
												}{' '}
												problems ·{' '}
												{round.audience === 'kids'
													? 'Kids'
													: 'Adults'}
											</div>
										</div>
										<span
											className={`badge ${round.open ? 'text-bg-success' : 'text-bg-secondary'}`}
										>
											{round.open ? 'Open' : 'Closed'}
										</span>
									</div>
								))}
							</section>
						</div>
						<div className="col-lg-5">
							<section className="content-card h-100">
								<div className="section-heading">
									<h2>Dispute resolution</h2>
								</div>
								<p className="mb-3">
									Climbers' results count once received. Use the results log to correct or reject a disputed entry.
								</p>
								<button
									className="btn btn-primary"
									onClick={() => openSection('results')}
								>
									Open results{' '}
									<i className="bi bi-arrow-right ms-1" />
								</button>
								<hr />
								<p className="small text-muted mb-0">
									This dashboard shows counts and workflow state. Rankings and Finals places are provisional until organizers confirm the event results.
								</p>
							</section>
						</div>
					</div>
				</>
			)}

			{tab === 'check-in' && (
				<div className="row g-4">
					<div className="col-lg-8">
						<section className="content-card">
							<div className="section-heading">
								<h2>Participants</h2>
								<span className="small text-muted">
									{checkedIn} / {data.participants.length}{' '}
									checked in
								</span>
							</div>
							<input
								className="form-control mb-3"
								type="search"
								placeholder="Search name, number, or category"
								value={search}
								onChange={(event) =>
									setSearch(event.target.value)
								}
								aria-label="Search participants"
							/>
							<div className="participant-list">
								{participants.map((item) => (
									<div key={item.id} className="list-row">
										<div>
											<strong>
												#{item.number} · {item.name}
											</strong>
											<div className="small text-muted">
												{item.category}
											</div>
										</div>
										<div className="participant-actions">
										{item.audience === 'adult' && !['111', '311'].includes(item.number) && <select
											className="form-select form-select-sm participant-category-select"
											aria-label={`Category for #${item.number} ${item.name}`}
											value={isAdultCategory(item.category) ? item.category : ''}
											onChange={(event) => mode === 'supabase'
												? void remote.setCategory(item.id, event.target.value).catch(() => {})
												: setCategory(item.id, event.target.value)}
											disabled={remote.loading || remote.busy}
										>
											<option value="" disabled>Assign category</option>
											{adultCategories.map((category) => <option key={category} value={category}>{category}</option>)}
										</select>}
										<button
											className={`btn btn-sm ${item.checkedIn ? 'btn-outline-secondary' : 'btn-primary'}`}
											onClick={() => mode === 'supabase' ? void remote.checkIn(item.id, !item.checkedIn).catch(() => {}) : checkIn(item.id)}
											disabled={remote.loading || remote.busy}
										>
											{item.checkedIn
												? 'Undo check-in'
												: 'Check in'}
										</button>
										</div>
									</div>
								))}
								{participants.length === 0 && (
									<p className="text-muted my-3">
										No participants match your search.
									</p>
								)}
							</div>
						</section>
					</div>
					<div className="col-lg-4">
						<section className="content-card">
							<div className="section-heading">
								<h2>Add walk-in</h2>
							</div>
							<form onSubmit={addWalkIn}>
								<label
									className="form-label"
									htmlFor="walk-name"
								>
									Name
								</label>
								<input
									id="walk-name"
									className="form-control mb-3"
									value={newName}
									onChange={(event) =>
										setNewName(event.target.value)
									}
									required
								/>
								<label
									className="form-label"
									htmlFor="walk-number"
								>
									Competitor number
								</label>
								<input
									id="walk-number"
									className="form-control mb-3"
									value={newNumber}
									onChange={(event) =>
										setNewNumber(event.target.value)
									}
									required
								/>
								<label
									className="form-label"
									htmlFor="walk-audience"
								>
									Round group
								</label>
								<select
									id="walk-audience"
									className="form-select mb-3"
									value={newAudience}
									onChange={(event) => {
										setNewAudience(event.target.value as 'adult' | 'kids')
										setNewCategory('')
									}}
								>
									<option value="adult">Adult</option>
									<option value="kids">Kids</option>
								</select>
								<label
									className="form-label"
									htmlFor="walk-category"
								>
									Category
								</label>
								<select
									id="walk-category"
									className="form-select mb-3"
									value={newCategory}
									onChange={(event) => setNewCategory(event.target.value)}
									required
								>
									<option value="" disabled>Choose category</option>
									{(newAudience === 'kids' ? [kidsCategory] : adultCategories).map((category) =>
										<option key={category} value={category}>{category}</option>,
									)}
								</select>
								{walkInAccount && <p className="alert alert-success small" role="status">Account #{walkInAccount.number} created. Give this PIN to the climber: <strong>{walkInAccount.pin}</strong>. It disappears when you leave this screen.</p>}
								{formError && (
									<p
										className="text-danger small"
										role="alert"
									>
										{formError}
									</p>
								)}
								<button className="btn btn-primary w-100" disabled={remote.loading || remote.busy}>
									Add participant
								</button>
							</form>
						</section>
					</div>
				</div>
			)}

			{tab === 'results' && (
				<section className="content-card">
					<div className="section-heading flex-wrap">
						<div>
							<h2>Recorded results</h2>
							<p className="small text-muted mb-0">
								Provisional qualification and Finals points. Finals ties use qualification points, then fewer tries to Top and Zone.
							</p>
						</div>
						<div className="d-flex flex-wrap align-items-center gap-2">
							<button type="button" className="btn btn-outline-primary btn-sm" onClick={() => openSection('finals')}>Enter Finals scores</button>
							<button type="button" className="btn btn-primary btn-sm" onClick={openManualResult} disabled={remote.loading || remote.busy || manualSaving || manualParticipants.length === 0}>
								<i className="bi bi-plus-lg me-1" aria-hidden="true" /> Add result
							</button>
							<select
								className="form-select form-select-sm filter-select"
								value={filter}
								onChange={(event) => setFilter(event.target.value)}
								aria-label="Filter results by group"
							>
								<option value="all">All groups</option>
								<option value="adult">Adults</option>
								<option value="kids">Kids</option>
							</select>
						</div>
					</div>
					{manualMessage && <p className="alert alert-success" role="status">{manualMessage}</p>}
					{manualOpen && <div className="border rounded-3 p-3 mb-4">
						<h3 className="h5 mb-1">Add a result manually</h3>
						<p className="small text-muted mb-3">Records one turn. Organizers can backfill a result after a round closes; use Resolve dispute to change a settled result.</p>
						<form onSubmit={saveManualResult}>
							<div className="row g-3">
								<div className="col-md-4">
									<label className="form-label" htmlFor="manual-competitor">Competitor</label>
									<select id="manual-competitor" className="form-select" value={manualParticipantId} onChange={(event) => {
										setManualParticipantId(event.target.value)
										setManualProblemId('')
										setManualResult('top')
										setManualError('')
									}} required disabled={manualSaving}>
										<option value="">Select competitor</option>
										{[...manualParticipants].sort((a, b) => a.number.localeCompare(b.number)).map((item) =>
											<option key={item.id} value={item.id}>#{item.number} · {item.name}</option>,
										)}
									</select>
								</div>
								<div className="col-md-4">
									<label className="form-label" htmlFor="manual-problem">Problem</label>
									<select id="manual-problem" className="form-select" value={manualProblemId} onChange={(event) => {
										setManualProblemId(event.target.value)
										setManualResult('top')
										setManualError('')
									}} required disabled={!manualParticipant || manualSaving}>
										<option value="">Select problem</option>
										{data.rounds.filter((round) => round.audience === manualParticipant?.audience).map((round) =>
											<optgroup key={round.id} label={`${round.name}${round.open ? '' : ' (closed)'}`}>
												{data.problems.filter((item) => item.roundId === round.id)
													.sort((a, b) => a.wall.localeCompare(b.wall) || a.number - b.number)
													.map((item) => <option key={item.id} value={item.id}>{problemLabel(item)}</option>)}
											</optgroup>,
										)}
									</select>
								</div>
								<div className="col-md-4">
									<label className="form-label" htmlFor="manual-result">Result</label>
									<select id="manual-result" className="form-select" value={manualResult} onChange={(event) => setManualResult(event.target.value as Result)} disabled={!manualProblem || manualSaving}>
										{(manualProblem ? resultOptionsForRound(manualProblem.roundId) : ['top'] as Result[]).map((item) =>
											<option key={item} value={item}>{item === 'no-send' ? 'No send' : item === 'zone' ? 'Zone' : 'Top'}</option>,
										)}
									</select>
								</div>
							</div>
							{manualCurrent && <p className="small mt-3 mb-0" role="status">Current result: <strong>{manualCurrent.result === 'no-send' ? 'No send' : manualCurrent.result}</strong>. This entry will become the latest result.</p>}
							{manualCurrent?.organizerLocked && <p className="alert alert-warning mt-3 mb-0">An organizer settled this result. Use Resolve dispute in the log.</p>}
							{manualProblem && !data.rounds.find((round) => round.id === manualProblem.roundId)?.open && <p className="small text-muted mt-3 mb-0">This round is closed. This organizer entry will still be recorded and noted in the activity history.</p>}
							{manualError && <p className="alert alert-danger mt-3 mb-0" role="alert">{manualError}</p>}
							<div className="d-flex justify-content-end gap-2 mt-3">
								<button type="button" className="btn btn-outline-secondary" onClick={() => setManualOpen(false)} disabled={manualSaving}>Cancel</button>
								<button type="submit" className="btn btn-primary" disabled={!manualParticipant || !manualProblem || manualCurrent?.organizerLocked || manualSaving || remote.busy}>Record result</button>
							</div>
						</form>
					</div>}
					<div className="table-responsive">
						<table className="table align-middle results-table">
							<thead>
								<tr>
									<th>Climber</th>
									<th>Round</th>
									<th>Recorded tops</th>
									<th>Recorded entries</th>
									<th>Points</th>
									<th>Provisional place</th>
									<th>Entries</th>
								</tr>
							</thead>
							<tbody>
								{resultParticipants.flatMap((participant) =>
									data.rounds
										.filter(
											(round) =>
												round.audience ===
												participant.audience,
										)
										.map((round) => {
											const problemIds = data.problems
												.filter(
													(item) =>
														item.roundId ===
														round.id,
												)
												.map((item) => item.id)
											const count = countResults(
												data.scores,
												participant.id,
												problemIds,
												round.id,
											)
											const tally = tallies.find((item) =>
												item.competitorId === participant.id && item.roundId === round.id,
											)
											const finalsTally = round.id === 'finals'
												? finalsTallies.find((item) => item.competitorId === participant.id)
												: undefined
											return (
												<tr
													key={`${participant.id}-${round.id}`}
												>
													<td>
														<strong>
															#
															{participant.number}{' '}
															· {participant.name}
														</strong>
														<small className="d-block text-muted">
															{
																participant.category
															}
														</small>
													</td>
													<td>{round.name}</td>
													<td>{finalsTally?.tops ?? tally?.tops ?? count.tops}</td>
													<td>{finalsTally?.recorded ?? tally?.recorded ?? count.recorded}</td>
													<td>{round.id === 'finals' ? finalsTally?.recorded ? finalsTally.points.toLocaleString() : '—' : tally?.missingPoints ? 'Points pending' : tally?.recorded ? tally.points?.toLocaleString() : '—'}</td>
													<td>{finalsTally?.position ? `#${finalsTally.position}` : tally?.position ? `#${tally.position}` : '—'}</td>
													<td>
														<button
															className="btn btn-link btn-sm p-0"
															onClick={() =>
																document
																	.getElementById(
																		'score-log',
																	)
																	?.scrollIntoView(
																		{
																			behavior:
																				'smooth',
																		},
																	)
															}
														>
															View log
														</button>
													</td>
												</tr>
											)
										}),
								)}
							</tbody>
						</table>
					</div>
					<div id="score-log" className="mt-3">
						<h3 className="h6">Score log</h3>
						<div className="table-responsive">
							<table className="table table-sm align-middle">
								<thead>
									<tr>
										<th>Competitor</th>
										<th>Problem</th>
										<th>Result</th>
										<th>Status</th>
										<th>Action</th>
									</tr>
								</thead>
								<tbody>
									{(mode === 'supabase' ? remote.scoreLog : data.scores).map((score) => (
										<tr key={score.id}>
											<td>
												#
												{
													person(score.participantId)
														?.number
												}
											</td>
											<td>
												{problem(score.problemId) &&
													problemLabel(
														problem(
															score.problemId,
														)!,
													)}
											</td>
											<td>
												{score.result === 'zone' &&
												problem(score.problemId)
													?.roundId ===
													'adult-qualification'
													? 'Zone · needs correction'
													: score.result}
											</td>
											<td>
												<span
												className={`badge ${score.status === 'verified' ? 'text-bg-success' : 'text-bg-warning'}`}
												>
												{score.status === 'verified' ? 'recorded' : score.status}
												</span>
											</td>
											<td>
											{data.scores.some((current) => current.id === score.id) ? (
												<button
													className="btn btn-link btn-sm p-0"
													onClick={() => openCorrection(score)}
													disabled={remote.loading || remote.busy}
												>
													Resolve dispute
												</button>
											) : <span className="text-muted small">Superseded</span>}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				</section>
			)}

			{tab === 'finals' && <FinalsEntry
				participants={data.participants.filter((item) => item.audience === 'adult' && !['111', '311'].includes(item.number))}
				scores={mode === 'supabase' ? remote.scoreLog : demoData.scores}
				manualMarks={finalsMarks}
				tallies={finalsTallies}
				busy={remote.busy || remote.loading}
				onSave={saveFinalsScores}
			/>}

			{tab === 'rounds' && (
				<div className="row g-4">
					<div className="col-lg-7">
						<section className="content-card">
							<div className="section-heading">
								<h2>Round controls</h2>
							</div>
							{data.rounds.map((round) => (
								<div className="list-row" key={round.id}>
									<div>
										<strong>{round.name}</strong>
										<div className="small text-muted">
											{
												data.problems.filter(
													(item) =>
														item.roundId ===
														round.id,
												).length
											}{' '}
											problems ·{' '}
											{round.audience === 'kids'
												? 'Kids'
												: 'Adults'}
										</div>
									</div>
									<button
										className={`btn btn-sm ${round.open ? 'btn-outline-danger' : 'btn-success'}`}
										onClick={() => mode === 'supabase'
										? void remote.setRoundOpen(round.id, !round.open).catch(() => {})
										: setRoundOpen(round.id, !round.open)}
										disabled={remote.loading || remote.busy}
									>
										{round.open
											? 'Close submissions'
											: 'Open submissions'}
									</button>
								</div>
							))}
							<p className="small text-muted mt-3 mb-0">
								Closing a round blocks new competitor
								submissions. Organizers can still correct
								existing entries.
							</p>
						</section>
						<section className="content-card mt-4">
							<div className="section-heading">
								<h2>Problem setup</h2>
							</div>
							<p className="small text-muted">
								Set optional points for each problem. {mode === 'supabase'
									? 'These values are shared through Supabase. Saving requires internet. They do not affect totals or rankings yet.'
									: 'These values are saved only in this browser demo and do not affect totals or rankings yet.'}
							</p>
							{mode === 'supabase' && (
								<div className="d-flex align-items-center gap-3 mb-3">
									<button type="button" className="btn btn-outline-dark btn-sm" onClick={() => void loadRemotePoints()} disabled={pointsLoading || pointsSaving}>Refresh points</button>
									{pointsLoading && <span className="small text-muted" role="status">Loading from Supabase…</span>}
								</div>
							)}
							<form onSubmit={savePoints}>
								<label
									className="form-label"
									htmlFor="points-round"
								>
									Round
								</label>
								<select
									id="points-round"
									className="form-select mb-4"
									value={pointsRoundId}
															disabled={pointsLoading || pointsSaving || !remotePointsReady}
									onChange={(event) => {
										setPointsRoundId(
											event.target.value as RoundId,
										)
										setPointsError('')
										setPointsMessage('')
									}}
								>
									{data.rounds.filter((round) => round.id !== 'finals').map((round) => (
										<option key={round.id} value={round.id}>
											{round.name}
										</option>
									))}
								</select>
								{pointWalls.map((wall) => (
									<fieldset className="mb-4" key={wall}>
										<legend className="h6 mb-3">
											{wall === 'Kids' ||
											wall === 'Finals'
												? wall
												: `Wall ${wall}`}
										</legend>
										<div className="row g-3">
											{pointProblems
												.filter(
													(problem) =>
														problem.wall === wall,
												)
												.map((problem) => (
													<div
														className="col-6 col-md-4"
														key={problem.id}
													>
														<label
															className="form-label small"
															htmlFor={`points-${problem.id}`}
														>
															Problem{' '}
															{String(
																problem.number,
															).padStart(2, '0')}
														</label>
														<input
															id={`points-${problem.id}`}
															className="form-control"
															type="number"
															min="0"
															step="any"
															inputMode="decimal"
															value={
																pointDraft[
																	problem.id
																] ?? ''
															}
														disabled={pointsLoading || pointsSaving || !remotePointsReady}
															onChange={(
																event,
															) => {
																setPointDraft(
																	(
																		current,
																	) => ({
																		...current,
																		[problem.id]:
																			event
																				.target
																				.value,
																	}),
																)
																setPointsError(
																	'',
																)
																setPointsMessage(
																	'',
																)
															}}
															placeholder="Not set"
														/>
													</div>
												))}
										</div>
									</fieldset>
								))}
								{pointsError && (
									<p
										className="text-danger small"
										role="alert"
									>
										{pointsError}
									</p>
								)}
								{pointsMessage && (
									<p
										className="text-success small"
										role="status"
									>
										{pointsMessage}
									</p>
								)}
								<button
									type="submit"
									className="btn btn-primary"
									disabled={pointsLoading || pointsSaving || !remotePointsReady}
								>
									Save {selectedPointsRound?.name ?? 'round'}{' '}
									points
								</button>
							</form>
						</section>
					</div>
					<div className="col-lg-5">
						<section className="content-card">
							<div className="section-heading">
								<h2>Activity history</h2>
							</div>
							{data.audit.length ? (
								<div className="audit-list">
									{data.audit.slice(0, 30).map((entry) => (
										<div
											className="audit-entry"
											key={entry.id}
										>
											<strong>{entry.action}</strong>
											<small>
												{new Date(
													entry.at,
												).toLocaleString()}
											</small>
											<p>{entry.detail}</p>
										</div>
									))}
								</div>
							) : (
								<p className="text-muted mb-0">
									{mode === 'supabase' ? 'Organizer actions will appear here.' : 'Actions in this demo will appear here.'}
								</p>
							)}
						</section>
						{mode === 'demo' && <section className="content-card mt-4">
							<h2 className="h6">Demo data</h2>
							<p className="small text-muted">
								Reset this browser to the sample participants
								and scores.
							</p>
							<button
								className="btn btn-outline-danger btn-sm"
								onClick={() => {
									if (
										window.confirm(
											'Reset all local demo changes?',
										)
									)
										reset()
								}}
							>
								Reset demo
							</button>
						</section>}
					</div>
				</div>
			)}

			{correction && (
				<div
					className="modal-backdrop-custom"
					role="presentation"
					onMouseDown={() => setCorrection(null)}
				>
					<div
						className="correction-dialog"
						role="dialog"
						aria-modal="true"
						aria-labelledby="correction-heading"
						onMouseDown={(event) => event.stopPropagation()}
					>
						<div className="d-flex justify-content-between align-items-start mb-3">
							<div>
								<p className="eyebrow mb-1">
									DISPUTE RESOLUTION
								</p>
								<h2 id="correction-heading" className="h4 mb-0">
									Correct or reject result
								</h2>
							</div>
							<button
								className="btn-close"
								aria-label="Close"
								onClick={() => setCorrection(null)}
							/>
						</div>
						<p className="small text-muted">
							#{person(correction.participantId)?.number} ·{' '}
							{problem(correction.problemId) &&
								problemLabel(problem(correction.problemId)!)}
						</p>
						<form onSubmit={saveCorrection}>
							<label
								className="form-label"
								htmlFor="correct-result"
							>
								Result
							</label>
							<select
								id="correct-result"
								className="form-select mb-3"
								value={correctResult}
								onChange={(event) =>
									setCorrectResult(
										event.target.value as Result,
									)
								}
							>
								{resultOptionsForRound(
									problem(correction.problemId)?.roundId ??
										'adult-qualification',
								).map((item) => (
									<option key={item} value={item}>
										{item === 'no-send'
											? 'No send'
											: item === 'top'
												? 'Top'
												: 'Zone'}
									</option>
								))}
							</select>
							<label
								className="form-label"
								htmlFor="correction-reason"
							>
								Reason for change
							</label>
							<textarea
								id="correction-reason"
								className="form-control mb-3"
								rows={2}
								maxLength={500}
								value={reason}
								onChange={(event) =>
									setReason(event.target.value)
								}
								required
							/>
							{formError && (
								<p className="text-danger small" role="alert">
									{formError}
								</p>
							)}
							<div className="d-flex justify-content-end gap-2">
								{correction.status !== 'rejected' && <button
									type="button"
									className="btn btn-outline-danger me-auto"
									onClick={() => void rejectCorrection()}
									disabled={remote.busy}
								>
									Reject result
								</button>}
								<button
									type="button"
									className="btn btn-outline-secondary"
									onClick={() => setCorrection(null)}
								>
									Cancel
								</button>
								<button
									type="submit"
									className="btn btn-primary"
									disabled={remote.busy}
								>
									Save correction
								</button>
							</div>
						</form>
					</div>
				</div>
			)}
		</main>
	)
}

function Metric({
	label,
	value,
	icon,
}: {
	label: string
	value: number
	icon: string
}) {
	return (
		<div className="metric-card">
			<div className="d-flex justify-content-between">
				<span>{label}</span>
				<i className={`bi bi-${icon}`} />
			</div>
			<strong>{value}</strong>
		</div>
	)
}
