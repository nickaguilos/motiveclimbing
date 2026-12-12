import type { AppData } from './model'

// Keep user-entered names/categories inert when opened in spreadsheet software.
const cell = (value: string | number | null) => {
  const raw = String(value ?? '')
  const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replaceAll('"', '""')}"`
}

export function resultsCsv(data: AppData): string {
  const header = ['competitor_number', 'participant', 'category', 'audience', 'checked_in', 'round', 'wall', 'problem', 'result', 'attempts', 'status', 'updated_at', 'source', 'top_tries', 'zone_tries']
  const rows: Array<Array<string | number | null>> = data.scores.map((score) => {
    const participant = data.participants.find((item) => item.id === score.participantId)
    const problem = data.problems.find((item) => item.id === score.problemId)
    return [participant?.number ?? '', participant?.name ?? '', participant?.category ?? '', participant?.audience ?? '', participant?.checkedIn ? 'yes' : 'no', problem?.roundId ?? '', problem?.wall ?? '', problem?.number ?? '', score.result, score.attempts, score.status === 'verified' ? 'recorded' : score.status, score.updatedAt, 'turn', null, null]
  })
  for (const mark of data.finalsMarks) {
    const participant = data.participants.find((item) => item.id === mark.competitorId)
    const problem = data.problems.find((item) => item.id === mark.problemId)
    rows.push([participant?.number ?? '', participant?.name ?? '', participant?.category ?? '', participant?.audience ?? '', participant?.checkedIn ? 'yes' : 'no', 'finals', problem?.wall ?? 'Finals', problem?.number ?? '', mark.result, null, 'recorded', '', 'organizer Finals', mark.topTries, mark.zoneTries])
  }
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function downloadCsv(data: AppData, filename = 'slopers-sleighbells-demo-results.csv') {
  const blob = new Blob(['\uFEFF', resultsCsv(data)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
