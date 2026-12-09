import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { demoCategoryMates, type CategoryMate } from '../lib/rankings'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import './Rankings.scss'

export function Rankings() {
	const { mode, participant, profile } = useAuth()
	const { data: demoData } = useStore()
	const [mates, setMates] = useState<CategoryMate[]>([])
	const [loading, setLoading] = useState(mode === 'supabase')
	const [error, setError] = useState('')
	const [reload, setReload] = useState(0)

	useEffect(() => {
		if (mode !== 'supabase' || !participant || !supabase) return
		let active = true
		setLoading(true)
		setError('')
		void supabase.rpc('category_mates').then(({ data, error }) => {
			if (!active) return
			setMates(error ? [] : ((data ?? []) as CategoryMate[]))
			setError(
				error ? 'Could not load your category. Please try again.' : '',
			)
			setLoading(false)
		})
		return () => {
			active = false
		}
	}, [mode, participant?.id, reload])

	if (!participant) return null
	const demoMates =
		mode === 'demo'
			? demoCategoryMates(demoData, participant, profile?.nickname)
			: []
	const visibleMates = mode === 'demo' ? demoMates : mates

	return (
		<main className="container py-4 py-lg-5 flex-grow-1 rankings-page">
			<header className="mb-4">
				<p className="eyebrow mb-2">YOUR CATEGORY</p>
				<h1 className="display-title mb-2">Rankings</h1>
				<p className="text-muted mb-0">
					{participant.category} ·{' '}
					{participant.audience === 'kids' ? 'Kids' : 'Adults'}
				</p>
			</header>
			<section
				className="content-card"
				aria-label={`${participant.category} rankings`}
			>
				<div className="rankings-empty text-center">
					<i className="bi bi-trophy" aria-hidden="true" />
					<h2 className="h4 mt-3">Standings are coming</h2>
					<p className="text-muted mb-0">
						Placings will appear here when verified scores are
						connected. You’ll only see your category.
					</p>
				</div>
				<div className="d-flex align-items-center justify-content-between gap-3 mb-3">
					<h2 className="h5 mb-0">Category mates</h2>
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
					<ul className="list-unstyled mb-0">
						{visibleMates.map((mate) => (
							<li
								className="ranking-row"
								key={mate.competitor_number}
							>
								<span className="ranking-number">
									#{mate.competitor_number}
								</span>
								<strong>{mate.display_name}</strong>
								{mate.is_self && (
									<span className="badge text-bg-primary ms-auto">
										You
									</span>
								)}
							</li>
						))}
					</ul>
				)}
			</section>
		</main>
	)
}
