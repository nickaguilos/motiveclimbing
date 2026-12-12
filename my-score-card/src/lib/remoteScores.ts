import { useCallback, useEffect, useRef, useState } from 'react'
import type { Result, Score } from './model'
import { supabase } from './supabase'

const DATABASE_NAME = 'my-score-card-scores-v1'
const STORE_NAME = 'submissions'

interface StoredScore {
	id: string
	competitorId: string
	problemId: string
	result: Result
	attempts: number | null
	status: 'pending' | 'verified' | 'rejected'
	organizerLocked?: boolean
	clientCreatedAt: string
	receivedAt: string | null
	delivery: 'queued' | 'sent'
}

interface ServerScore {
	id: string
	competitor_id: string
	problem_id: string
	result: Result
	attempts: number | null
	status: 'pending' | 'verified' | 'rejected'
	organizer_locked: boolean
	client_created_at: string
	received_at: string
}

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE_NAME, 1)
		request.onupgradeneeded = () => {
			const database = request.result
			const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' })
			store.createIndex('competitorId', 'competitorId')
		}
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

async function saveEntry(entry: StoredScore): Promise<void> {
	const database = await openDatabase()
	try {
		await new Promise<void>((resolve, reject) => {
			const transaction = database.transaction(STORE_NAME, 'readwrite')
			transaction.objectStore(STORE_NAME).put(entry)
			transaction.oncomplete = () => resolve()
			transaction.onerror = () => reject(transaction.error)
			transaction.onabort = () => reject(transaction.error)
		})
	} finally {
		database.close()
	}
}

async function removeEntry(id: string): Promise<void> {
	const database = await openDatabase()
	try {
		await new Promise<void>((resolve, reject) => {
			const transaction = database.transaction(STORE_NAME, 'readwrite')
			transaction.objectStore(STORE_NAME).delete(id)
			transaction.oncomplete = () => resolve()
			transaction.onerror = () => reject(transaction.error)
			transaction.onabort = () => reject(transaction.error)
		})
	} finally {
		database.close()
	}
}

async function readEntries(competitorId: string): Promise<StoredScore[]> {
	const database = await openDatabase()
	try {
		return await new Promise<StoredScore[]>((resolve, reject) => {
			const request = database.transaction(STORE_NAME, 'readonly')
				.objectStore(STORE_NAME)
				.index('competitorId')
				.getAll(competitorId)
			request.onsuccess = () => resolve(request.result as StoredScore[])
			request.onerror = () => reject(request.error)
		})
	} finally {
		database.close()
	}
}

function toScore(entry: StoredScore, participantId: string): Score {
	return {
		id: entry.id,
		participantId,
		problemId: entry.problemId,
		result: entry.result,
		attempts: entry.attempts,
		status: entry.status,
		organizerLocked: entry.organizerLocked,
		updatedAt: entry.clientCreatedAt,
	}
}

export function useRemoteScores(competitorId: string | null) {
	const [entries, setEntries] = useState<StoredScore[]>([])
	const [error, setError] = useState('')
	const syncing = useRef(false)

	const refresh = useCallback(async () => {
		if (!competitorId || !supabase) return
		setEntries(await readEntries(competitorId))
		if (navigator.onLine) {
			try {
				const { data, error: fetchError } = await supabase.from('score_submissions')
					.select('id, competitor_id, problem_id, result, attempts, status, organizer_locked, client_created_at, received_at')
					.order('received_at', { ascending: false })
					.limit(1000)
				if (fetchError) throw fetchError
				for (const row of (data ?? []) as ServerScore[]) {
					await saveEntry({
						id: row.id,
						competitorId: row.competitor_id,
						problemId: row.problem_id,
						result: row.result,
						attempts: row.attempts,
						status: row.status,
						organizerLocked: row.organizer_locked,
						clientCreatedAt: row.client_created_at,
						receivedAt: row.received_at,
						delivery: 'sent',
					})
				}
				setError('')
				setEntries(await readEntries(competitorId))
			} catch {
				setError('Could not refresh scores. Saved results remain on this phone.')
			}
		}
	}, [competitorId])

	const retry = useCallback(async () => {
		if (!competitorId || !supabase || syncing.current || !navigator.onLine) return
		syncing.current = true
		try {
			const queued = (await readEntries(competitorId))
				.filter((entry) => entry.delivery === 'queued')
				.sort((a, b) => a.clientCreatedAt.localeCompare(b.clientCreatedAt))
			if (queued.length > 0) {
				const { data } = await supabase.auth.getSession()
				if (!data.session) {
					setError('Sign in again to send the results saved on this phone.')
					return
				}
			}
			for (const entry of queued) {
				const { error: submitError } = await supabase.rpc('submit_score', {
					p_id: entry.id,
					p_problem_id: entry.problemId,
					p_result: entry.result,
					p_attempts: entry.attempts,
					p_client_created_at: entry.clientCreatedAt,
				})
				if (submitError) {
					if (submitError.message.includes('Result locked by organizer')) {
						await removeEntry(entry.id)
						await refresh()
						setError('An organizer settled this result. Your unsent change was not applied.')
						return
					}
					setError('A result is still saved on this phone. Tap Retry when connected.')
					break
				}
				await saveEntry({ ...entry, status: 'verified', delivery: 'sent', receivedAt: new Date().toISOString() })
				setError('')
				setEntries(await readEntries(competitorId))
			}
			await refresh()
		} catch {
			setError('Could not sync scores. Your saved results are still on this phone.')
		} finally {
			syncing.current = false
		}
	}, [competitorId, refresh])

	useEffect(() => {
		setEntries([])
		setError('')
		void refresh().then(retry).catch(() => {
			setError('Could not open saved results on this phone.')
		})
		const onOnline = () => { void retry() }
		const onVisible = () => { if (document.visibilityState === 'visible') void retry() }
		window.addEventListener('online', onOnline)
		document.addEventListener('visibilitychange', onVisible)
		const interval = window.setInterval(() => { void retry() }, 30_000)
		return () => {
			window.removeEventListener('online', onOnline)
			document.removeEventListener('visibilitychange', onVisible)
			window.clearInterval(interval)
		}
	}, [refresh, retry])

	const submit = useCallback(async (input: {
		problemId: string
		result: Result
	}) => {
		if (!competitorId) throw new Error('Log in before recording a result.')
		const latestForProblem = (await readEntries(competitorId))
			.filter((entry) => entry.problemId === input.problemId)
			.sort((a, b) => b.clientCreatedAt.localeCompare(a.clientCreatedAt))[0]
		if (latestForProblem?.organizerLocked) throw new Error('An organizer settled this result. Ask the desk to change it.')
		const entry: StoredScore = {
			id: crypto.randomUUID(),
			competitorId,
			problemId: input.problemId,
			result: input.result,
			attempts: 1,
			status: 'pending',
			clientCreatedAt: new Date().toISOString(),
			receivedAt: null,
			delivery: 'queued',
		}
		await saveEntry(entry)
		setEntries(await readEntries(competitorId))
		void retry()
	}, [competitorId, retry])

	const ordered = entries
		.filter((entry) => entry.competitorId === competitorId)
		.sort((a, b) => b.clientCreatedAt.localeCompare(a.clientCreatedAt))
	const latest = ordered.filter((entry, index) =>
		ordered.findIndex((candidate) => candidate.problemId === entry.problemId) === index,
	)
	const received = ordered.filter((entry) => entry.delivery === 'sent')
	const latestReceived = received.filter((entry, index) =>
		received.findIndex((candidate) => candidate.problemId === entry.problemId) === index,
	)
	return {
		scores: latest.map((entry) => toScore(entry, competitorId ?? '')),
		recordedScores: latestReceived.map((entry) => toScore(entry, competitorId ?? '')),
		history: received.map((entry) => toScore(entry, competitorId ?? '')),
		queuedProblemIds: new Set(latest.filter((entry) => entry.delivery === 'queued').map((entry) => entry.problemId)),
		queuedCount: entries.filter((entry) => entry.competitorId === competitorId && entry.delivery === 'queued').length,
		error,
		submit,
		retry,
	}
}
