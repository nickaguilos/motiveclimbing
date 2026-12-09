import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export function Login() {
	const { mode, ready, participantId, profile, login } = useAuth()
	const navigate = useNavigate()
	const [number, setNumber] = useState('')
	const [pin, setPin] = useState('')
	const [error, setError] = useState('')
	const [busy, setBusy] = useState(false)

	if (!ready)
		return (
			<main className="access-page container flex-grow-1" role="status">
				Opening your scorecard…
			</main>
		)
	if (participantId)
		return (
			<Navigate
				to={profile?.onboarded ? '/scorecard' : '/onboarding'}
				replace
			/>
		)

	const onSubmit = async (event: FormEvent) => {
		event.preventDefault()
		setBusy(true)
		if (!(await login(number, pin))) {
			setError(
				mode === 'demo'
					? 'That competitor number and PIN did not match the demo account.'
					: 'Could not sign in. Check your number and PIN, or ask the organizer.',
			)
			setBusy(false)
			return
		}
		navigate('/onboarding', { replace: true })
	}

	return (
		<main className="access-page container">
			<div className="card p-4 border-0 shadow w-75">
				<h1>Ready to climb?</h1>
				<form onSubmit={onSubmit}>
					<label
						className="form-label fw-semibold"
						htmlFor="competitor-number"
					>
						Competitor number
					</label>
					<input
						id="competitor-number"
						className="form-control form-control mb-3"
						inputMode="numeric"
						autoComplete="off"
						value={number}
						onChange={(event) => {
							setNumber(event.target.value.replace(/\D/g, ''))
							setError('')
						}}
						placeholder="e.g. 024"
						required
					/>

					<label
						className="form-label fw-semibold"
						htmlFor="competitor-pin"
					>
						Four digit PIN
					</label>
					<input
						id="competitor-pin"
						className="form-control form-control mb-2"
						type="password"
						inputMode="numeric"
						autoComplete="off"
						pattern="[0-9]{4}"
						maxLength={4}
						value={pin}
						onChange={(event) => {
							setPin(
								event.target.value
									.replace(/\D/g, '')
									.slice(0, 4),
							)
							setError('')
						}}
						placeholder="••••"
						required
					/>

					{error && (
						<p className="text-danger small mt-3 mb-0" role="alert">
							{error}
						</p>
					)}

					<button
						className="btn btn-primary btn w-100 mt-4"
						type="submit"
						disabled={busy}
					>
						{busy ? 'Opening…' : 'Open My Scorecard'}{' '}
						<i
							className="bi bi-arrow-right ms-1"
							aria-hidden="true"
						/>
					</button>
				</form>
			</div>
		</main>
	)
}
