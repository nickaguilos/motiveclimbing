import { useEffect, useRef, useState, type FormEvent } from 'react'
import { finalsProblemPoints, finalsProblemResult, type FinalsScoreEntry, type FinalsTally } from '../lib/finals'
import type { FinalsManualMark, Participant, Result, Score } from '../lib/model'

type Draft = { result: Result | 'recorded'; topTries: string; zoneTries: string }
const problemIds = ['finals-1', 'finals-2', 'finals-3'] as const
const emptyDraft = (): Draft => ({ result: 'recorded', topTries: '', zoneTries: '' })
const resultLabel = (result: Result | null) => result === 'no-send' ? 'No send' : result === 'top' ? 'Top' : result === 'zone' ? 'Zone' : 'Unrecorded'

export function FinalsEntry({ participants, scores, manualMarks, tallies, busy, onSave }: {
	participants: Participant[]
	scores: Score[]
	manualMarks: FinalsManualMark[]
	tallies: FinalsTally[]
	busy: boolean
	onSave: (competitorId: string, entries: FinalsScoreEntry[]) => Promise<void>
}) {
	const [selectedId, setSelectedId] = useState('')
	const [drafts, setDrafts] = useState<Record<string, Draft>>({})
	const [search, setSearch] = useState('')
	const [error, setError] = useState('')
	const [message, setMessage] = useState('')
	const [saving, setSaving] = useState(false)
	const formRef = useRef<HTMLDivElement>(null)
	const selected = participants.find((item) => item.id === selectedId)
	const listed = participants.filter((item) => `${item.number} ${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase()))
		.sort((a, b) => a.category.localeCompare(b.category) || Number(a.number) - Number(b.number))

	useEffect(() => {
		setDrafts(Object.fromEntries(problemIds.map((problemId) => {
			const mark = manualMarks.find((item) => item.competitorId === selectedId && item.problemId === problemId)
			return [problemId, mark ? {
				result: mark.result,
				topTries: mark.topTries?.toString() ?? '',
				zoneTries: mark.zoneTries?.toString() ?? '',
			} : emptyDraft()]
		})))
		setError('')
		setMessage('')
	}, [selectedId])
	useEffect(() => {
		if (selectedId) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
	}, [selectedId])

	const update = (problemId: string, next: Partial<Draft>) => {
		setDrafts((current) => ({ ...current, [problemId]: { ...(current[problemId] ?? emptyDraft()), ...next } }))
		setError('')
	}

	const save = async (event: FormEvent) => {
		event.preventDefault()
		if (!selected) return
		const entries: FinalsScoreEntry[] = []
		for (const problemId of problemIds) {
			const draft = drafts[problemId] ?? emptyDraft()
			const topTries = draft.topTries.trim() === '' ? null : Number(draft.topTries)
			const zoneTries = draft.zoneTries.trim() === '' ? null : Number(draft.zoneTries)
			const valid = draft.result === 'recorded' || draft.result === 'no-send' ||
				draft.result === 'top' && Number.isInteger(topTries) && Number.isInteger(zoneTries) && topTries! >= 1 && zoneTries! >= 1 && zoneTries! <= topTries! ||
				draft.result === 'zone' && Number.isInteger(zoneTries) && zoneTries! >= 1
			if (!valid) {
				setError(`Enter valid attempt counts for Finals problem ${problemId.at(-1)}.`)
				return
			}
			entries.push({
				problemId,
				result: draft.result === 'recorded' ? null : draft.result,
				topTries: draft.result === 'top' ? topTries : null,
				zoneTries: draft.result === 'top' || draft.result === 'zone' ? zoneTries : null,
			})
		}
		setSaving(true)
		setError('')
		try {
			await onSave(selected.id, entries)
			setMessage(`Finals scores saved for #${selected.number} ${selected.name}.`)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'Could not save Finals scores. Try again.')
		} finally {
			setSaving(false)
		}
	}

	return <section className="content-card" aria-label="Manual Finals scoring">
		<div className="section-heading"><div>
			<h2>Finals scoring</h2>
			<p className="small text-muted mb-0">Enter each climber’s result and attempts for all three problems. A saved organizer result takes precedence over recorded turns. Choose “Use recorded turns” to remove it.</p>
		</div></div>
		{selected && <div className="border rounded-3 p-3 mb-4" ref={formRef}>
			<h3 className="h5 mb-1">#{selected.number} · {selected.name}</h3>
			<p className="small text-muted mb-3">{selected.category}</p>
			<form onSubmit={save}>
				<div className="row g-3">
					{problemIds.map((problemId, index) => {
						const draft = drafts[problemId] ?? emptyDraft()
						const mark = finalsProblemResult(scores, selected.id, problemId, manualMarks)
						return <div className="col-lg-4" key={problemId}>
							<div className="border rounded-3 p-3 h-100">
								<h4 className="h6">Problem {index + 1}</h4>
								<p className="small text-muted">Currently counts: {resultLabel(mark.result)} · {finalsProblemPoints(mark.result)} pts</p>
								<label className="form-label" htmlFor={`${problemId}-result`}>Result</label>
								<select id={`${problemId}-result`} className="form-select mb-3" value={draft.result} disabled={saving || busy}
									onChange={(event) => {
									const result = event.target.value as Draft['result']
									update(problemId, { result, topTries: result === 'top' ? draft.topTries || '1' : '', zoneTries: result === 'top' || result === 'zone' ? draft.zoneTries || '1' : '' })
								}}>
									<option value="recorded">Use recorded turns</option>
									<option value="top">Top · 25 pts</option>
									<option value="zone">Zone · 10 pts</option>
									<option value="no-send">No send · 0 pts</option>
								</select>
								{draft.result === 'top' && <div className="mb-3">
									<label className="form-label" htmlFor={`${problemId}-top`}>Attempts to Top</label>
									<input id={`${problemId}-top`} className="form-control" type="number" inputMode="numeric" min="1" step="1" required value={draft.topTries} disabled={saving || busy} onChange={(event) => update(problemId, { topTries: event.target.value })} />
								</div>}
								{(draft.result === 'top' || draft.result === 'zone') && <div>
									<label className="form-label" htmlFor={`${problemId}-zone`}>Attempts to Zone</label>
									<input id={`${problemId}-zone`} className="form-control" type="number" inputMode="numeric" min="1" max={draft.result === 'top' ? draft.topTries : undefined} step="1" required value={draft.zoneTries} disabled={saving || busy} onChange={(event) => update(problemId, { zoneTries: event.target.value })} />
								</div>}
							</div>
						</div>
					})}
				</div>
				{error && <p className="text-danger small mt-3" role="alert">{error}</p>}
				{message && <p className="text-success small mt-3" role="status">{message}</p>}
				<div className="d-flex gap-2 mt-3">
					<button type="submit" className="btn btn-primary" disabled={saving || busy}>{saving ? 'Saving…' : 'Save this climber'}</button>
					<button type="button" className="btn btn-outline-dark" disabled={saving || busy} onClick={() => setSelectedId('')}>Close</button>
				</div>
			</form>
		</div>}
		<label className="form-label" htmlFor="finals-search">Find a climber</label>
		<input id="finals-search" className="form-control mb-3" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Number, name, or category" />
		<div className="table-responsive"><table className="table align-middle results-table">
			<thead><tr><th>Climber</th><th>Problem 1</th><th>Problem 2</th><th>Problem 3</th><th>Points</th><th>Place</th><th>Entry</th></tr></thead>
			<tbody>{listed.map((climber) => {
				const tally = tallies.find((item) => item.competitorId === climber.id)
				return <tr key={climber.id}>
					<td><strong>#{climber.number} · {climber.name}</strong><small className="d-block text-muted">{climber.category}</small></td>
					{problemIds.map((problemId) => {
						const mark = finalsProblemResult(scores, climber.id, problemId, manualMarks)
						return <td key={problemId}>{resultLabel(mark.result)}{manualMarks.some((item) => item.competitorId === climber.id && item.problemId === problemId) && <small className="d-block text-muted">Organizer</small>}</td>
					})}
					<td>{tally?.recorded ? `${tally.points} pts` : '—'}</td>
					<td>{tally?.position ? `#${tally.position}` : '—'}</td>
					<td><button type="button" className="btn btn-outline-primary btn-sm" disabled={saving || busy} onClick={() => setSelectedId(climber.id)}>Enter scores</button></td>
				</tr>
			})}</tbody>
		</table></div>
	</section>
}
