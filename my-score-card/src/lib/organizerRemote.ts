import { useCallback, useEffect, useState } from 'react'
import { initialData, type AppData, type Result, type RoundId, type Score } from './model'
import { supabase } from './supabase'
import { tallyFromRow, type RunningTally, type RunningTallyRow } from './tally'
import { finalsManualMarkFromRow, finalsTallyFromRow, type FinalsManualMarkRow, type FinalsTally, type FinalsTallyRow } from './finals'
import type { FinalsManualMark } from './model'

type Snapshot = Pick<AppData, 'participants' | 'rounds' | 'scores' | 'audit'>

export function organizerDataFromSnapshot(snapshot: Snapshot) {
	const scoreLog = [...snapshot.scores].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
	const seen = new Set<string>()
	const latest = scoreLog.filter((score) => {
		const key = `${score.participantId}:${score.problemId}`
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})
	return { data: { ...initialData, ...snapshot, scores: latest }, scoreLog }
}

export function useOrganizerRemote(enabled: boolean) {
	const [data, setData] = useState<AppData>({
		...initialData,
		participants: [],
		scores: [],
		audit: [],
	})
	const [scoreLog, setScoreLog] = useState<Score[]>([])
	const [tallies, setTallies] = useState<RunningTally[]>([])
	const [finalsTallies, setFinalsTallies] = useState<FinalsTally[]>([])
	const [finalsMarks, setFinalsMarks] = useState<FinalsManualMark[]>([])
	const [loading, setLoading] = useState(enabled)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState('')

	const refresh = useCallback(async (silent = false) => {
		if (!enabled || !supabase) return
		if (!silent) setLoading(true)
		try {
			const [snapshotResult, standingsResult, finalsResult, marksResult] = await Promise.all([
				supabase.rpc('organizer_snapshot'),
				supabase.rpc('organizer_standings'),
				supabase.rpc('organizer_finals_standings'),
				supabase.rpc('organizer_finals_marks'),
			])
			if (snapshotResult.error) throw snapshotResult.error
			if (standingsResult.error) throw standingsResult.error
			if (finalsResult.error) throw finalsResult.error
			if (marksResult.error) throw marksResult.error
			const response = snapshotResult.data
			const next = organizerDataFromSnapshot(response as Snapshot)
			setScoreLog(next.scoreLog)
			setData(next.data)
			setTallies(((standingsResult.data ?? []) as RunningTallyRow[]).map(tallyFromRow))
			setFinalsTallies(((finalsResult.data ?? []) as FinalsTallyRow[]).map(finalsTallyFromRow))
			setFinalsMarks(((marksResult.data ?? []) as FinalsManualMarkRow[]).map(finalsManualMarkFromRow))
			setError('')
		} catch {
			setError('Could not load organizer data from Supabase. Try Refresh.')
		} finally {
			if (!silent) setLoading(false)
		}
	}, [enabled])

	useEffect(() => {
		void refresh()
		const onVisible = () => { if (document.visibilityState === 'visible') void refresh(true) }
		const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(true) }, 30_000)
		document.addEventListener('visibilitychange', onVisible)
		return () => {
			document.removeEventListener('visibilitychange', onVisible)
			window.clearInterval(interval)
		}
	}, [refresh])

	const run = useCallback(async (name: string, args: Record<string, unknown>) => {
		if (!supabase) throw new Error('Supabase is not configured.')
		setBusy(true)
		setError('')
		try {
			const { error: actionError } = await supabase.rpc(name, args)
			if (actionError) throw actionError
			await refresh()
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'Could not save this organizer change.')
			throw cause
		} finally {
			setBusy(false)
		}
	}, [refresh])

	const addWalkIn = async (name: string, number: string, category: string, audience: 'adult' | 'kids') => {
		if (!supabase) throw new Error('Supabase is not configured.')
		setBusy(true)
		setError('')
		try {
			const { data: response, error: actionError } = await supabase.functions.invoke('organizer-walk-in', {
				body: { name, number, category, audience },
			})
			if (actionError || !response?.pin) throw actionError ?? new Error('Could not create the walk-in account.')
			await refresh()
			return response as { number: string; pin: string }
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'Could not add this competitor.')
			throw cause
		} finally {
			setBusy(false)
		}
	}

	return {
		data,
		scoreLog,
		tallies,
		finalsTallies,
		finalsMarks,
		loading,
		busy,
		error,
		refresh,
		checkIn: (id: string, checkedIn: boolean) => run('organizer_check_in', { p_competitor_id: id, p_checked_in: checkedIn }),
		setCategory: (id: string, category: string) => run('organizer_set_category', { p_competitor_id: id, p_category: category }),
		setRoundOpen: (id: RoundId, open: boolean) => run('organizer_set_round', { p_round_id: id, p_open: open }),
		recordResult: (id: string, competitorId: string, problemId: string, result: Result) => run('organizer_record_result', {
			p_id: id,
			p_competitor_id: competitorId,
			p_problem_id: problemId,
			p_result: result,
		}),
		saveFinalsMarks: (competitorId: string, marks: Array<{ problemId: string; result: Result | null; topTries: number | null; zoneTries: number | null }>) => run('organizer_save_finals_marks', {
			p_competitor_id: competitorId,
			p_scores: marks.map((mark) => ({ problemId: mark.problemId, result: mark.result, topTries: mark.topTries, zoneTries: mark.zoneTries })),
		}),
		reject: (id: string, reason: string) => run('organizer_review_score', { p_score_id: id, p_action: 'reject', p_reason: reason }),
		correct: (id: string, result: Result, attempts: number | null, reason: string) => run('organizer_review_score', {
			p_score_id: id,
			p_action: 'correct',
			p_result: result,
			p_attempts: attempts,
			p_reason: reason,
		}),
		addWalkIn,
	}
}
