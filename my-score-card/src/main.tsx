import React, { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { StoreProvider } from './lib/store'
import { Scorecard } from './components/Scorecard'
import { Organizer } from './components/Organizer'
import motiveLogo from '../../assets/logos/m-icon-blue.svg'
import './styles.scss'

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  return <StoreProvider><HashRouter>
		<div className="app-shell">
			<header className="site-header">
				<div className="container d-flex align-items-center justify-content-between gap-3 py-3">
					<NavLink to="/scorecard/qualification" className="brand text-decoration-none" aria-label="My Score Card home">
						<span className="brand-mark">
							<img src={motiveLogo} alt="Motive" />
						</span>
					</NavLink>
						
					<div className="menu-wrap" ref={menuRef}>
						<button type="button" className="menu-toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="site-menu" onClick={() => setMenuOpen((open) => !open)}>
							<i className={`bi ${menuOpen ? 'bi-x-lg' : 'bi-list'}`} aria-hidden="true" />
						</button>
						<nav id="site-menu" className="header-menu" aria-label="Main navigation" hidden={!menuOpen}>
							<div className="menu-section-label"><i className="bi bi-grid-3x3-gap me-2" aria-hidden="true" />Scorecard</div>
							<NavLink to="/scorecard/qualification" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill nav-subitem ${isActive ? 'active' : ''}`}>Qualification</NavLink>
							<NavLink to="/scorecard/finals" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill nav-subitem ${isActive ? 'active' : ''}`}>Finals</NavLink>
							<NavLink to="/organizer" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-pill ${isActive ? 'active' : ''}`}><i className="bi bi-sliders me-2" aria-hidden="true" />Organizer</NavLink>
						</nav>
					</div>
				</div>
			</header>
		
			{/* <div className="demo-strip"><div className="container d-flex align-items-center gap-2 py-2"><i className="bi bi-info-circle" /><span><strong>Local demo</strong> · Changes save in this browser only. There is no login, live sync, or official scoring yet.</span></div></div> */}
			
			<Routes><Route path="/scorecard" element={<Navigate to="/scorecard/qualification" replace />} /><Route path="/scorecard/:round" element={<Scorecard />} /><Route path="/organizer" element={<Organizer />} /><Route path="*" element={<Navigate to="/scorecard/qualification" replace />} /></Routes>
		
			<footer className="site-footer"><div className="container d-flex flex-column flex-sm-row justify-content-between gap-2 py-4"><span>Slopers &amp; Sleighbells · December 12, 2026</span><span>Prototype for competition workflow testing</span></div></footer>
		</div>
  	</HashRouter></StoreProvider>
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
