import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Moon, Sun, Menu, X, LogOut, LayoutDashboard, ScanFace } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleLogout = () => { logout(); navigate('/'); };

  const navLinks = [
    { label: 'Home',         href: '/' },
    { label: 'How It Works', href: '/#how-it-works' },
    { label: 'Features',     href: '/#features' },
    { label: 'DMML',         href: '/#dmml' },
  ];

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 transition-all duration-300"
      style={{
        background: scrolled ? 'rgba(9,9,11,0.92)' : 'transparent',
        backdropFilter: scrolled ? 'blur(20px)' : 'none',
        borderBottom: scrolled ? '1px solid rgba(255,255,255,0.07)' : '1px solid transparent',
      }}>
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 h-16 flex items-center justify-between gap-6">

        {/* Logo */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg,#6366f1,#4f46e5)' }}>
            <ScanFace className="w-4.5 h-4.5 text-white w-[18px] h-[18px]" />
          </div>
          <span className="text-base font-display font-extrabold text-white">EventLens</span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navLinks.map((l) => (
            l.href.startsWith('/#') ? (
              <a key={l.label} href={l.href}
                className="text-zinc-400 hover:text-white transition-colors duration-200">
                {l.label}
              </a>
            ) : (
              <Link key={l.label} to={l.href}
                className="text-zinc-400 hover:text-white transition-colors duration-200">
                {l.label}
              </Link>
            )
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="hidden md:flex items-center gap-3">
          <button onClick={toggleTheme}
            className="p-2 rounded-xl transition-colors text-zinc-500 hover:text-zinc-200"
            style={{ border: '1px solid rgba(255,255,255,0.08)' }}
            aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <>
              <Link to={user.role === 'admin' ? '/admin' : '/customer'}
                className="btn-primary text-sm py-2 px-4">
                <LayoutDashboard className="w-4 h-4" />
                {user.role === 'admin' ? 'Admin Portal' : 'My Portal'}
              </Link>
              <button onClick={handleLogout}
                className="p-2 rounded-xl text-zinc-500 hover:text-red-400 transition-colors"
                style={{ border: '1px solid rgba(255,255,255,0.08)' }}
                title="Sign out">
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <Link to="/admin/login"
              className="btn-primary text-sm py-2 px-5">
              Organizer Login
            </Link>
          )}
        </div>

        {/* Mobile hamburger */}
        <button onClick={() => setOpen(!open)}
          className="md:hidden p-2 rounded-xl text-zinc-400 hover:text-white transition-colors"
          style={{ border: '1px solid rgba(255,255,255,0.08)' }}
          aria-label="Menu">
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {open && (
        <div className="md:hidden px-5 pb-5 space-y-2"
          style={{ background: 'rgba(9,9,11,0.97)', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          {navLinks.map((l) => (
            l.href.startsWith('/#') ? (
              <a key={l.label} href={l.href} onClick={() => setOpen(false)}
                className="block py-2 text-sm font-medium text-zinc-400 hover:text-white transition-colors">
                {l.label}
              </a>
            ) : (
              <Link key={l.label} to={l.href} onClick={() => setOpen(false)}
                className="block py-2 text-sm font-medium text-zinc-400 hover:text-white transition-colors">
                {l.label}
              </Link>
            )
          ))}

          <div className="pt-3 flex gap-2"
            style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <button onClick={toggleTheme}
              className="p-2.5 rounded-xl text-zinc-500 hover:text-white transition-colors"
              style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <>
                <Link to={user.role === 'admin' ? '/admin' : '/customer'}
                  onClick={() => setOpen(false)}
                  className="btn-primary flex-1 text-sm py-2.5">
                  Open Dashboard
                </Link>
                <button onClick={handleLogout}
                  className="p-2.5 rounded-xl text-red-400 transition-colors"
                  style={{ border: '1px solid rgba(239,68,68,0.2)' }}>
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <Link to="/admin/login" onClick={() => setOpen(false)}
                className="btn-primary flex-1 text-sm py-2.5">
                Organizer Login
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
