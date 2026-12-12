import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import {
	categoryStandingFromRow,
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
			const { data, error } = await supabase!.rpc(isOrganizer ? 'organizer_standings' : 'category_standings')
			if (!active) return
			if (error) setError('Could not load live standings. Please try again.')
			else {
				if (isOrganizer) setOrganizerMates(((data ?? []) as OrganizerStandingRow[]).map(organizerStandingFromRow))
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
	}, [mode, participant?.id, isOrganizer, reload])

	if (!participant) return null
	const demoMates =
		mode === 'demo'
			? demoCategoryStandings(demoData, participant, profile?.nickname)
			: []
	const visibleMates = mode === 'demo' ? demoMates : mates
	const groups = isOrganizer
		? groupOrganizerStandings(organizerMates)
		: [{ category: participant.category, audience: participant.audience, standings: visibleMates }]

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
				<p className="text-muted small mb-3">Provisional rankings within each category. Each problem's latest Top earns its points; Zone and No send earn zero. Equal totals share a place. Finals placing remains manual.</p>
				{loading ? (
					<p role="status" className="text-muted mb-0">
						{isOrganizer ? 'Loading climber rankings…' : 'Loading your category…'}
					</p>
				) : error ? (
					<p role="alert" className="text-danger mb-0">
						{error}
					</p>
			) : groups.every((group) => group.standings.length === 0) ? (
					<p className="text-muted mb-0">
						No climbers are listed yet.
					</p>
				) : (
				<div>
					{groups.map((group) => <div className="ranking-group" key={`${group.audience}:${group.category}`}>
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
