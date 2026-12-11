import { createHash } from 'node:crypto'
import { readdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

const outputDirectory = new URL('../dist/', import.meta.url)
const root = outputDirectory.pathname

async function filesIn(directory) {
	const entries = await readdir(directory, { withFileTypes: true })
	const files = await Promise.all(entries.map(async (entry) => {
		const path = join(directory, entry.name)
		return entry.isDirectory() ? filesIn(path) : [path]
	}))
	return files.flat()
}

const assets = (await filesIn(join(root, 'assets')))
	.map((path) => `./${relative(root, path).replaceAll('\\', '/')}`)
const precache = ['./index.html', './favicon.svg', ...assets]
const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12)

const source = `const CACHE_NAME = 'my-score-card-${version}'
const PRECACHE = ${JSON.stringify(precache)}

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)))
	self.skipWaiting()
})

self.addEventListener('activate', (event) => {
	event.waitUntil(Promise.all([
		caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('my-score-card-') && key !== CACHE_NAME).map((key) => caches.delete(key)))),
		self.clients.claim(),
	]))
})

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url)
	if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return
	if (event.request.mode === 'navigate') {
		event.respondWith(fetch(event.request).catch(() => caches.match(new URL('./index.html', self.registration.scope))))
		return
	}
	event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)))
})
`

await writeFile(join(root, 'sw.js'), source)
console.log(`Generated offline app cache with ${precache.length} files`)
