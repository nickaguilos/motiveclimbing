import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { calculateFinalsTallies, finalsStandingFromRow, type FinalsStanding, type FinalsStandingRow } from '../lib/finals'
import {
	categoryStandingFromRow,
	demoCategoryMates,
	demoCategoryStandings,
	groupOrganizerStandings,
	organizerStandingFromRow,
	type CategoryStanding,
	type CategoryStandingRow,
	type OrganizerStanding,
	type OrganizerStandingRow,
} from '../lib/rankings'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import './Rankings.scss'

export function Rankings() {
	const { mode, participant, profile } = useAuth()
	const { data: demoData } = useStore()
	const isOrganizer = participant?.number === '111'
	const [mates, setMates] = useState<CategoryStanding[]>([])
	const [organizerMates, setOrganizerMates] = useState<OrganizerStanding[]>([])
	const [finalsMates, setFinalsMates] = useState<FinalsStanding[]>([])
	const [selectedRound, setSelectedRound] = useState<'qualification' | 'finals'>('qualification')
	const [loading, setLoading] = useState(mode === 'supabase')
	const [error, setError] = useState('')
	const [reload, setReload] = useState(0)

	useEffect(() => {
		if (mode !== 'supabase' || !participant || !supabase) return
		let active = true
		const refresh = async (showLoading: boolean) => {
			if (showLoading) {
				setLoading(true)
				setError('')
			}
			const finals = selectedRound === 'finals'
			const functionName = finals
				? isOrganizer ? 'organizer_finals_standings' : 'category_finals_standings'
				: isOrganizer ? 'organizer_standings' : 'category_standings'
			const { data, error } = await supabase!.rpc(functionName)
			if (!active) return
			if (error) setError('Could not load live standings. Please try again.')
			else {
				if (finals) setFinalsMates(((data ?? []) as FinalsStandingRow[]).map(finalsStandingFromRow))
				else if (isOrganizer) setOrganizerMates(((data ?? []) as OrganizerStandingRow[]).map(organizerStandingFromRow))
				else setMates(((data ?? []) as CategoryStandingRow[]).map(categoryStandingFromRow))
				setError('')
			}
			if (showLoading) setLoading(false)
		}
		void refresh(true)
		const onVisible = () => { if (document.visibilityState === 'visible') void refresh(false) }
		const interval = window.setInterval(onVisible, 30_000)
		document.addEventListener('visibilitychange', onVisible)
		return () => {
			active = false
			window.clearInterval(interval)
			document.removeEventListener('visibilitychange', onVisible)
		}
	}, [mode, participant?.id, isOrganizer, selectedRound, reload])

	if (!participant) return null
	const demoMates =
		mode === 'demo'
			? demoCategoryStandings(demoData, participant, profile?.nickname)
			: []
	const visibleMates = mode === 'demo' ? demoMates : mates
	const groups = isOrganizer
		? groupOrganizerStandings(organizerMates)
		: [{ category: participant.category, audience: participant.audience, standings: visibleMates }]
	const demoFinals = mode === 'demo'
		? calculateFinalsTallies(demoData, demoData.scores)
		: []
	const demoFinalsMates = isOrganizer
		? demoData.participants.filter((item) => item.audience === 'adult' && !['111', '311'].includes(item.number)).map((item) => ({
			competitor_number: item.number,
			display_name: item.name,
			is_self: false,
			category: item.category,
		}))
		: demoCategoryMates(demoData, participant, profile?.nickname)
	const visibleFinals = mode === 'demo'
		? demoFinalsMates.map((mate) => {
			const climber = demoData.participants.find((item) => item.number === mate.competitor_number)
			const tally = demoFinals.find((item) => item.competitorId === climber?.id)
			return {
				...mate,
				category: climber?.category,
				recorded: tally?.recorded ?? 0,
				tops: tally?.tops ?? 0,
				zones: tally?.zones ?? 0,
				points: tally?.points ?? 0,
				qualificationPoints: tally?.qualificationPoints ?? null,
				topTries: tally?.topTries ?? 0,
				zoneTries: tally?.zoneTries ?? 0,
				position: tally?.position ?? null,
			} satisfies FinalsStanding
		}).sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || Number(a.competitor_number) - Number(b.competitor_number))
		: finalsMates
	const groupedFinals = new Map<string, FinalsStanding[]>()
	for (const mate of visibleFinals) {
		const category = mate.category ?? ''
		groupedFinals.set(category, [...(groupedFinals.get(category) ?? []), mate])
	}
	const finalsGroups = isOrganizer
		? [...groupedFinals.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([category, standings]) => ({ category, standings }))
		: [{ category: participant.category, standings: visibleFinals }]

	return (
		<main className="container py-4 py-lg-5 flex-grow-1 rankings-page">
			<section
				className="content-card"
				aria-label={isOrganizer ? 'Organizer rankings' : `${participant.category} rankings`}
			>
				<div className="rankings-empty text-center">
					<i className="bi bi-trophy" aria-hidden="true" />
					<h2 className="h4 mt-3">Live standings</h2>
				</div>
				{participant.audience === 'adult' && <div className="btn-group mb-3" role="group" aria-label="Ranking round">
					<button type="button" className={`btn btn-sm ${selectedRound === 'qualification' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setSelectedRound('qualification')}>Qualification</button>
					<button type="button" className={`btn btn-sm ${selectedRound === 'finals' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setSelectedRound('finals')}>Finals</button>
				</div>}
				<div className="d-flex align-items-center justify-content-between gap-3 mb-3">
					<h2 className="h5 mb-0">{isOrganizer ? 'Climber rankings' : participant.category}</h2>
					{mode === 'supabase' && (
						<button
							type="button"
							className="btn btn-link btn-sm"
							onClick={() => setReload((current) => current + 1)}
							disabled={loading}
						>
							<i
								className="bi bi-arrow-clockwise me-1"
								aria-hidden="true"
							/>
							Refresh
						</button>
					)}
				</div>
				<p className="text-muted small mb-3">{selectedRound === 'finals'
					? 'Provisional Finals within each category. Top earns 25, Zone earns 10, and No send earns 0 per problem. Ties use qualification points, then fewer tries to Top and Zone.'
					: "Provisional rankings within each category. Each problem’s latest Top earns its points; Zone and No send earn zero. Equal totals share a place."}</p>
				{loading ? (
					<p role="status" className="text-muted mb-0">
						{isOrganizer ? 'Loading climber rankings…' : 'Loading your category…'}
					</p>
				) : error ? (
					<p role="alert" className="text-danger mb-0">
						{error}
					</p>
			) : (selectedRound === 'finals' ? finalsGroups : groups).every((group) => group.standings.length === 0) ? (
					<p className="text-muted mb-0">
						No climbers are listed yet.
					</p>
				) : (
				<div>
					{selectedRound === 'finals' ? finalsGroups.map((group) => <div className="ranking-group" key={`finals:${group.category}`}>
						{isOrganizer && <h3 className="h6 mb-2">{group.category}</h3>}
						<ol className="list-unstyled mb-0">{group.standings.map((mate) => <li className="ranking-row" key={mate.competitor_number}>
							<span className="ranking-position" aria-label={mate.position === null ? 'No provisional position yet' : `Provisional position ${mate.position}`}>{mate.position ?? '—'}</span>
							<span className="ranking-number">#{mate.competitor_number}</span>
							<strong className="ranking-name">{mate.display_name}</strong>
							{mate.is_self && <span className="badge text-bg-primary">You</span>}
							<span className="ranking-score">
								<strong>{mate.recorded ? `${mate.points} pts` : '—'}</strong>
								<small>{mate.recorded ? `${mate.tops} Top · ${mate.zones} Zone` : 'Not started'}</small>
								{mate.recorded > 0 && <small>{mate.qualificationPoints === null ? 'Qualification points pending' : `Qual ${mate.qualificationPoints} · Top tries ${mate.topTries} · Zone tries ${mate.zoneTries}`}</small>}
							</span>
						</li>)}</ol>
					</div>) : groups.map((group) => <div className="ranking-group" key={`${group.audience}:${group.category}`}>
						{isOrganizer && <h3 className="h6 mb-2">{group.category}</h3>}
						<ol className="list-unstyled mb-0">
						{group.standings.map((mate) => (
							<li
								className="ranking-row"
								key={mate.competitor_number}
							>
								<span className="ranking-position" aria-label={mate.position === null ? 'No provisional position yet' : `Provisional position ${mate.position}`}>{mate.position ?? '—'}</span>
								<span className="ranking-number">
									#{mate.competitor_number}
								</span>
								<strong className="ranking-name">{mate.display_name}</strong>
								{mate.is_self && (
									<span className="badge text-bg-primary">
										You
									</span>
								)}
								<span className="ranking-score">
									<strong>{mate.missingPoints > 0 ? 'Points pending' : `${mate.points ?? 0} pts`}</strong>
									<small>{mate.recorded === 0 ? 'Not started' : `${mate.tops} top${mate.tops === 1 ? '' : 's'}`}</small>
								</span>
							</li>
						))}
						</ol>
					</div>)}
				</div>
				)}
			</section>
		</main>
	)
}
