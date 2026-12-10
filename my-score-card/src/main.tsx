import React, { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { StoreProvider, useStore } from './lib/store'
import { AuthProvider, useAuth } from './lib/auth'
import { Scorecard } from './components/Scorecard'
import { Organizer, organizerSections } from './components/Organizer'
import { Login } from './components/Login'
import { Onboarding } from './components/Onboarding'
import { Rankings } from './components/Rankings'
import motiveLogo from '../../assets/logos/m-icon-blue.svg'
import './styles.scss'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
	window.addEventListener('load', () => {
		void navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { updateViaCache: 'none' })
	})
}

function EmptyPage({ name }: { name: string }) {
  return <main className="container flex-grow-1" aria-label={name} />
}

function RequireCompetitor({ children }: { children: React.ReactNode }) {
	const { ready, participantId, profile } = useAuth()
	if (!ready) return <main className="container py-5 flex-grow-1" role="status">Opening your scorecard…</main>
  if (!participantId) return <Navigate to="/login" replace />
  if (!profile?.onboarded) return <Navigate to="/onboarding" replace />
  return children
}

function OrganizerRoute() {
	const { mode, ready, participant, profile } = useAuth()
	if (mode === 'demo') return <Organizer />
	if (!ready) return <main className="container py-5 flex-grow-1" role="status">Opening organizer view…</main>
	if (!participant) return <Navigate to="/login" replace />
	if (!profile?.onboarded) return <Navigate to="/onboarding" replace />
	return participant.number === '111' ? <Organizer /> : <Navigate to="/scorecard" replace />
}

function AppShell() {
	const [menuOpen, setMenuOpen] = useState(false)
	const menuRef = useRef<HTMLDivElement>(null)
	const { pathname } = useLocation()
	const navigate = useNavigate()
	const { mode, participant, participantId, logout } = useAuth()
	const { data } = useStore()
	const accessPage = pathname === '/login' || pathname === '/onboarding'
	const showOrganizerMenu = participant?.number === '111' || (mode === 'demo' && pathname.startsWith('/organizer'))
	const pendingCount = mode === 'demo' ? data.scores.filter((score) => score.status === 'pending').length : 0

  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
		menuRef.current?.querySelector<HTMLButtonElement>('.bottom-nav-link')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

	return <div className={`app-shell ${accessPage ? 'app-shell-access' : ''}`}>
			{accessPage && <header className="site-header">
				<div className="container d-flex align-items-center py-3">
					<NavLink to="/scorecard" className="brand text-decoration-none" aria-label="My Score Card home">
						<span className="brand-mark"><img src={motiveLogo} alt="Motive" /></span>
					</NavLink>
				</div>
			</header>}

			<Routes>
				<Route path="/login" element={<Login />} />
				<Route path="/onboarding" element={<Onboarding />} />
				<Route path="/scorecard" element={<Navigate to="/scorecard/qualification" replace />} />
				<Route path="/scorecard/:round" element={<RequireCompetitor><Scorecard /></RequireCompetitor>} />
				<Route path="/rankings" element={<RequireCompetitor><Rankings /></RequireCompetitor>} />
				<Route path="/profile" element={<RequireCompetitor><EmptyPage name="Profile" /></RequireCompetitor>} />
				<Route path="/organizer" element={<Navigate to="/organizer/overview" replace />} />
				<Route path="/organizer/:section" element={<OrganizerRoute />} />
				<Route path="*" element={<Navigate to="/scorecard" replace />} />
			</Routes>

			{!accessPage && <nav className="bottom-nav" aria-label="Bottom navigation">
				<div className="container d-flex">
					<NavLink to="/scorecard" onClick={() => setMenuOpen(false)} className={() => `bottom-nav-link ${pathname.startsWith('/scorecard') ? 'active' : ''}`}><i className="bi bi-grid-3x3-gap" aria-hidden="true" /><span>Scorecard</span></NavLink>

					<NavLink to="/rankings" onClick={() => setMenuOpen(false)} className={({ isActive }) => `bottom-nav-link ${isActive ? 'active' : ''}`}><i className="bi bi-trophy" aria-hidden="true" /><span>Rankings</span></NavLink>

					<div className="menu-wrap" ref={menuRef}>
						<button type="button" className={`bottom-nav-link bottom-menu-toggle ${menuOpen || pathname === '/profile' || pathname.startsWith('/organizer') ? 'active' : ''}`} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="site-menu" onClick={() => setMenuOpen((open) => !open)}><i className={`bi ${menuOpen ? 'bi-x-lg' : 'bi-list'}`} aria-hidden="true" /><span>Menu</span></button>
						<div id="site-menu" className="bottom-menu" hidden={!menuOpen}>
							<NavLink to="/scorecard/qualification" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill nav-subitem ${isActive ? 'active' : ''}`}><i className="bi bi-award me-2" aria-hidden="true" />Qualification Round</NavLink>

							<NavLink to="/scorecard/finals" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill nav-subitem ${isActive ? 'active' : ''}`}><i className="bi bi-star me-2" aria-hidden="true" /> Finals Round</NavLink>

							{showOrganizerMenu && <>
								<div className="menu-section-label"><i className="bi bi-speedometer2 me-2" aria-hidden="true" />Organizer</div>
								{organizerSections.map((section) => <NavLink key={section.id} to={`/organizer/${section.id}`} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill nav-subitem ${isActive ? 'active' : ''}`}><i className={`bi bi-${section.icon} me-2`} aria-hidden="true" />{section.label}{section.id === 'verify' && pendingCount > 0 && <span className="tab-count ms-auto">{pendingCount}</span>}</NavLink>)}
							</>}
							{/* <NavLink to="/profile" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill ${isActive ? 'active' : ''}`}><i className="bi bi-person-circle me-2" aria-hidden="true" />Profile</NavLink> */}
							<hr />
							{participantId && <button type="button" className="nav-pill nav-logout" onClick={() => { void logout(); setMenuOpen(false); navigate('/login') }}><i className="bi bi-box-arrow-right me-2" aria-hidden="true" />Sign out</button>}
						</div>
					</div>
				</div>
			</nav>}
		
			<footer className="site-footer text-center">
				<div className="container d-flex flex-column flex-sm-row justify-content-between gap-2 py-4">
					<span>Slopers &amp; Sleighbells · December 12, 2026</span>
					<span className="fw-bold">My Scorecard by <u>Motive Supply</u><br></br> <span className="badge text-bg-secondary">Alpha V0.1</span></span>
				</div>
			</footer>
		</div>
}

function App() {
	return <StoreProvider><AuthProvider><HashRouter><AppShell /></HashRouter></AuthProvider></StoreProvider>
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
