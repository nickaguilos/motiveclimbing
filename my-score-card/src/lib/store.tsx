import {
	createContext,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from 'react'
import {
	initialData,
	isResultAllowed,
	type AppData,
	type FinalsManualMark,
	type Result,
	type RoundId,
} from './model'
import { isAdultCategory } from './categories'

const STORAGE_KEY = 'my-score-card-demo-v1'
const problemLayout = new Map(initialData.problems.map(({ id, wall, number }) => [id, { wall, number }]))

function readData(): AppData {
	try {
		const saved = localStorage.getItem(STORAGE_KEY)
		if (!saved) return structuredClone(initialData)
		const data: unknown = JSON.parse(saved)
		if (
			typeof data === 'object' &&
			data !== null &&
			'version' in data &&
			data.version === 1 &&
			'participants' in data &&
			Array.isArray(data.participants) &&
			'scores' in data &&
			Array.isArray(data.scores) &&
			'rounds' in data &&
			Array.isArray(data.rounds) &&
			'problems' in data &&
			Array.isArray(data.problems) &&
			'audit' in data &&
			Array.isArray(data.audit)
		) {
			const savedData = data as AppData
			return {
				...savedData,
				finalsMarks: Array.isArray(savedData.finalsMarks) ? savedData.finalsMarks : [],
				scores: savedData.scores.map((score) =>
					({ ...score, attempts: 1, status: score.status === 'pending' ? 'verified' : score.status }),
				),
				rounds: savedData.rounds.map((round) =>
					round.id === 'adult-qualification'
						? { ...round, name: 'Qualification' }
						: round,
				),
				problems: savedData.problems.map((problem) => ({
					...problem,
					...problemLayout.get(problem.id),
					points:
						typeof problem.points === 'number' &&
						Number.isFinite(problem.points) &&
						problem.points >= 0
							? problem.points
							: null,
				})),
			}
		}
	} catch {
		/* Fall back to the seed if browser storage is unavailable or corrupt. */
	}
	return structuredClone(initialData)
}

type ScoreInput = {
	participantId: string
	problemId: string
	result: Result
}

interface StoreValue {
	data: AppData
	submit: (input: ScoreInput) => boolean
	recordResult: (id: string, input: ScoreInput) => boolean
	reject: (scoreId: string, reason: string) => void
	correct: (
		scoreId: string,
		result: Result,
		attempts: number | null,
		reason: string,
	) => void
	checkIn: (participantId: string) => void
	setCategory: (participantId: string, category: string) => void
	addParticipant: (
		name: string,
		number: string,
		category: string,
		audience: 'adult' | 'kids',
	) => boolean
	setRoundOpen: (roundId: RoundId, open: boolean) => void
	setProblemPoints: (
		roundId: RoundId,
		points: Record<string, number | null>,
	) => boolean
	setFinalsMarks: (competitorId: string, marks: FinalsManualMark[]) => boolean
	reset: () => void
}

const Store = createContext<StoreValue | null>(null)
const uid = () => crypto.randomUUID()
const now = () => new Date().toISOString()

export function StoreProvider({ children }: { children: ReactNode }) {
	const [data, setData] = useState<AppData>(readData)

	useEffect(() => {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
		} catch {
			/* Demo still works without persistence. */
		}
	}, [data])

	useEffect(() => {
		const sync = (event: StorageEvent) => {
			if (event.key === STORAGE_KEY) setData(readData())
		}
		window.addEventListener('storage', sync)
		return () => window.removeEventListener('storage', sync)
	}, [])

	const submit = (input: ScoreInput) => {
		const participant = data.participants.find(
			(item) => item.id === input.participantId,
		)
		const problem = data.problems.find(
			(item) => item.id === input.problemId,
		)
		const round = data.rounds.find((item) => item.id === problem?.roundId)
		const settled = data.scores.find(
			(score) => score.participantId === input.participantId && score.problemId === input.problemId,
		)
		if (
			!participant ||
			!problem ||
			!round?.open ||
			settled?.organizerLocked ||
			participant.audience !== round.audience ||
			!isResultAllowed(round.id, input.result)
		)
			return false
		setData((current) => {
			const finals = problem.roundId === 'finals'
			const old = current.scores.find(
				(score) =>
					score.participantId === input.participantId &&
					score.problemId === input.problemId,
			)
			const score = {
				id: finals ? uid() : old?.id ?? uid(),
				...input,
				attempts: 1,
				status: 'verified' as const,
				updatedAt: now(),
			}
			return {
				...current,
				scores: [
					score,
					...current.scores.filter((item) => finals || item.id !== old?.id),
				],
				audit: old
					? [
							{
								id: uid(),
								at: now(),
								action: 'resubmitted',
								detail: `${participant.number} · ${problem.id}: ${old.result} (${old.status}) → ${input.result} (recorded)`,
							},
							...current.audit,
						]
					: current.audit,
			}
		})
		return true
	}

	const recordResult = (id: string, input: ScoreInput) => {
		const participant = data.participants.find((item) => item.id === input.participantId)
		const problem = data.problems.find((item) => item.id === input.problemId)
		const round = data.rounds.find((item) => item.id === problem?.roundId)
		const previous = data.scores.find((item) =>
			item.participantId === input.participantId && item.problemId === input.problemId,
		)
		if (!id || !participant || !problem || !round || participant.audience !== round.audience ||
			!isResultAllowed(round.id, input.result) || previous?.organizerLocked) return false
		setData((current) => {
			const finals = problem.roundId === 'finals'
			if (current.scores.some((item) => item.id === id)) return current
			const old = current.scores.find((item) =>
				item.participantId === input.participantId && item.problemId === input.problemId,
			)
			if (old?.organizerLocked) return current
			const at = now()
			return {
				...current,
				scores: [{ id, ...input, attempts: 1, status: 'verified' as const, updatedAt: at },
					...current.scores.filter((item) =>
						finals || item.participantId !== input.participantId || item.problemId !== input.problemId,
					)],
				audit: [{
					id: uid(),
					at,
					action: 'manual result',
					detail: `#${participant.number} ${problem.id}: ${input.result}${old ? ` (previous ${old.result})` : ''}`,
				}, ...current.audit],
			}
		})
		return true
	}

	const reject = (scoreId: string, reason: string) =>
		setData((current) => {
			const score = current.scores.find((item) => item.id === scoreId)
			if (!score || score.status === 'rejected' || reason.trim().length < 3) return current
			return {
				...current,
				scores: current.scores.map((item) =>
					item.id === scoreId ? { ...item, status: 'rejected', organizerLocked: true, updatedAt: now() } : item,
				),
				audit: [
					{
						id: uid(),
						at: now(),
						action: 'rejected',
						detail: `${score.participantId} · ${score.problemId}: ${score.result}. Reason: ${reason.trim()}`,
					},
					...current.audit,
				],
			}
		})

	const correct = (
		scoreId: string,
		result: Result,
		attempts: number | null,
		reason: string,
	) =>
		setData((current) => {
			const score = current.scores.find((item) => item.id === scoreId)
			const problem = current.problems.find(
				(item) => item.id === score?.problemId,
			)
			if (
				!score ||
				!problem ||
				!isResultAllowed(problem.roundId, result) ||
				!reason.trim() ||
				(attempts !== null &&
					(!Number.isInteger(attempts) || attempts < 1))
			)
				return current
			return {
				...current,
				scores: current.scores.map((item) =>
					item.id === scoreId
						? {
								...item,
								result,
								attempts,
								status: 'verified',
								organizerLocked: true,
								updatedAt: now(),
							}
						: item,
				),
				audit: [
					{
						id: uid(),
						at: now(),
						action: 'corrected',
						detail: `${score.participantId} · ${score.problemId}: ${score.result} (${score.attempts ?? '—'} attempts) → ${result} (${attempts ?? '—'} attempts). Reason: ${reason.trim()}`,
					},
					...current.audit,
				],
			}
		})

	const checkIn = (participantId: string) =>
		setData((current) => {
			const participant = current.participants.find(
				(item) => item.id === participantId,
			)
			if (!participant) return current
			return {
				...current,
				participants: current.participants.map((item) =>
					item.id === participantId
						? { ...item, checkedIn: !item.checkedIn }
						: item,
				),
				audit: [
					{
						id: uid(),
						at: now(),
						action: 'check-in',
						detail: `${participant.number} · ${participant.name}: ${participant.checkedIn ? 'unchecked' : 'checked in'}`,
					},
					...current.audit,
				],
			}
		})

	const setCategory = (participantId: string, category: string) => {
		if (!isAdultCategory(category)) return
		setData((current) => {
			const participant = current.participants.find((item) => item.id === participantId)
			if (!participant || participant.audience !== 'adult' || participant.category === category) return current
			return {
				...current,
				participants: current.participants.map((item) =>
					item.id === participantId ? { ...item, category } : item,
				),
				audit: [{
					id: uid(), at: now(), action: 'category',
					detail: `#${participant.number}: ${participant.category} → ${category}`,
				}, ...current.audit],
			}
		})
	}

	const addParticipant = (
		name: string,
		number: string,
		category: string,
		audience: 'adult' | 'kids',
	) => {
		if (
			!name.trim() ||
			!number.trim() ||
			!category.trim() ||
			data.participants.some((item) => item.number === number.trim())
		)
			return false
		setData((current) => ({
			...current,
			participants: [
				...current.participants,
				{
					id: uid(),
					name: name.trim(),
					number: number.trim(),
					category: category.trim(),
					audience,
					checkedIn: false,
				},
			],
			audit: [
				{
					id: uid(),
					at: now(),
					action: 'registered',
					detail: `${number.trim()} · ${name.trim()}`,
				},
				...current.audit,
			],
		}))
		return true
	}

	const setRoundOpen = (roundId: RoundId, open: boolean) =>
		setData((current) => ({
			...current,
			rounds: current.rounds.map((round) =>
				round.id === roundId ? { ...round, open } : round,
			),
			audit: [
				{
					id: uid(),
					at: now(),
					action: 'round',
					detail: `${roundId}: ${open ? 'opened' : 'closed'}`,
				},
				...current.audit,
			],
		}))

	const setFinalsMarks = (competitorId: string, marks: FinalsManualMark[]) => {
		const participant = data.participants.find((item) => item.id === competitorId)
		if (!participant || participant.audience !== 'adult' || marks.some((mark) => mark.competitorId !== competitorId)) return false
		setData((current) => ({
			...current,
			finalsMarks: [...current.finalsMarks.filter((mark) => mark.competitorId !== competitorId), ...marks],
			audit: [{ id: uid(), at: now(), action: 'Finals scores', detail: `#${participant.number} Finals scores updated` }, ...current.audit],
		}))
		return true
	}

	const setProblemPoints = (
		roundId: RoundId,
		points: Record<string, number | null>,
	) => {
		const entries = Object.entries(points)
		if (
			!data.rounds.some((round) => round.id === roundId) ||
			entries.some(
				([id, value]) =>
					!data.problems.some(
						(problem) =>
							problem.id === id && problem.roundId === roundId,
					) ||
					(value !== null && (!Number.isFinite(value) || value < 0)),
			)
		)
			return false
		setData((current) => {
			const changed = current.problems.filter(
				(problem) =>
					Object.hasOwn(points, problem.id) &&
					problem.points !== points[problem.id],
			)
			if (changed.length === 0) return current
			return {
				...current,
				problems: current.problems.map((problem) =>
					Object.hasOwn(points, problem.id)
						? { ...problem, points: points[problem.id] }
						: problem,
				),
				audit: [
					{
						id: uid(),
						at: now(),
						action: 'problem points',
						detail: `${roundId}: ${changed.map((problem) => `${problem.wall} ${problem.number}: ${problem.points ?? 'unset'} → ${points[problem.id] ?? 'unset'}`).join(', ')}`,
					},
					...current.audit,
				],
			}
		})
		return true
	}

	const reset = () => setData(structuredClone(initialData))

	return (
		<Store.Provider
			value={{
				data,
				submit,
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
			}}
		>
			{children}
		</Store.Provider>
	)
}

export function useStore(): StoreValue {
	const value = useContext(Store)
	if (!value) throw new Error('StoreProvider is missing')
	return value
}
