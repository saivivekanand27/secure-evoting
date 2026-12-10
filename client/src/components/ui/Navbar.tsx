import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from './Button';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const isLanding = location.pathname === '/';

  return (
    <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center group-hover:shadow-glow btn-transition">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10" stroke="white"/></svg>
            </div>
            <span className="text-lg font-bold text-primary-900">SecureVote</span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden md:flex items-center gap-6">
            {isLanding && (
              <>
                <a href="#how-it-works" className="text-sm font-medium text-slate-600 hover:text-primary-600 btn-transition">How It Works</a>
                <a href="#security" className="text-sm font-medium text-slate-600 hover:text-primary-600 btn-transition">Security</a>
                <a href="#roadmap" className="text-sm font-medium text-slate-600 hover:text-primary-600 btn-transition">Roadmap</a>
              </>
            )}
            {!isLanding && (
              <Link to="/" className="text-sm font-medium text-slate-600 hover:text-primary-600 btn-transition">Home</Link>
            )}

            <div className="h-5 w-px bg-slate-200" />

            {isAuthenticated && user ? (
              <div className="flex items-center gap-3">
                <span className="text-sm text-slate-600">
                  {user.fullName}
                </span>
                <Button variant="ghost" size="sm" onClick={logout}>
                  Logout
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/voter/login">
                  <Button variant="ghost" size="sm">Voter Login</Button>
                </Link>
                <Link to="/admin/login">
                  <Button variant="outline" size="sm">Admin</Button>
                </Link>
                <Link to="/voter/register">
                  <Button variant="primary" size="sm">Register</Button>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile hamburger */}
          <button
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 btn-transition"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white animate-slide-down">
          <div className="px-4 py-4 space-y-3">
            {isLanding && (
              <>
                <a href="#how-it-works" className="block text-sm text-slate-600 py-2" onClick={() => setMobileOpen(false)}>How It Works</a>
                <a href="#security" className="block text-sm text-slate-600 py-2" onClick={() => setMobileOpen(false)}>Security</a>
              </>
            )}
            {!isLanding && (
              <Link to="/" className="block text-sm text-slate-600 py-2" onClick={() => setMobileOpen(false)}>Home</Link>
            )}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              {isAuthenticated ? (
                <Button variant="ghost" fullWidth onClick={() => { logout(); setMobileOpen(false); }}>
                  Logout
                </Button>
              ) : (
                <>
                  <Link to="/voter/login" onClick={() => setMobileOpen(false)}><Button variant="ghost" fullWidth>Voter Login</Button></Link>
                  <Link to="/admin/login" onClick={() => setMobileOpen(false)}><Button variant="outline" fullWidth>Admin Login</Button></Link>
                  <Link to="/voter/register" onClick={() => setMobileOpen(false)}><Button variant="primary" fullWidth>Register</Button></Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
