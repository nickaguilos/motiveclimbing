import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { categoryStandingFromRow, demoCategoryStandings, type CategoryStanding, type CategoryStandingRow } from '../lib/rankings'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import './Rankings.scss'

export function Rankings() {
	const { mode, participant, profile } = useAuth()
	const { data: demoData } = useStore()
	const [mates, setMates] = useState<CategoryStanding[]>([])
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
			const { data, error } = await supabase!.rpc('category_standings')
			if (!active) return
			if (error) setError('Could not load live standings. Please try again.')
			else {
				setMates(((data ?? []) as CategoryStandingRow[]).map(categoryStandingFromRow))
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
	}, [mode, participant?.id, reload])

	if (!participant) return null
	const demoMates =
		mode === 'demo'
			? demoCategoryStandings(demoData, participant, profile?.nickname)
			: []
	const visibleMates = mode === 'demo' ? demoMates : mates

	return (
		<main className="container py-4 py-lg-5 flex-grow-1 rankings-page">
			<section
				className="content-card"
				aria-label={`${participant.category} rankings`}
			>
				<div className="rankings-empty text-center">
					<i className="bi bi-trophy" aria-hidden="true" />
					<h2 className="h4 mt-3">Live standings</h2>
				</div>
				<div className="d-flex align-items-center justify-content-between gap-3 mb-3">
					<h2 className="h5 mb-0">{participant.category}</h2>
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
				<p className="text-muted small mb-3">Provisional qualification points from the latest recorded result on each problem. Tops earn the problem's points; Zone and No send earn zero. Equal totals share a position. Finals placing remains manual.</p>
				{loading ? (
					<p role="status" className="text-muted mb-0">
						Loading your category…
					</p>
				) : error ? (
					<p role="alert" className="text-danger mb-0">
						{error}
					</p>
				) : visibleMates.length === 0 ? (
					<p className="text-muted mb-0">
						No climbers are listed yet.
					</p>
				) : (
					<ol className="list-unstyled mb-0">
						{visibleMates.map((mate) => (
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
									<strong>{mate.missingPoints > 0 ? 'Points pending' : mate.recorded === 0 ? 'Not started' : `${mate.points} pts`}</strong>
									<small>{mate.tops} top{mate.tops === 1 ? '' : 's'}</small>
								</span>
							</li>
						))}
					</ol>
				)}
			</section>
		</main>
	)
}
