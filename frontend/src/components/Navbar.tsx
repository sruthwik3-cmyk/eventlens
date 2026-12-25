import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Moon, Sun, Menu, X, LogOut, LayoutDashboard } from 'lucide-react';
import { Logo } from './Logo';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-50 glass-panel border-b border-t-0 border-x-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="shrink-0">
          <Logo />
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-zinc-300">
          <Link to="/" className="hover:text-brand-600 dark:hover:text-white transition-colors">Home</Link>
          <Link to="/events" className="hover:text-brand-600 dark:hover:text-white transition-colors">Explore Events</Link>
          <a href="/#how-it-works" className="hover:text-brand-600 dark:hover:text-white transition-colors">How It Works</a>
          <a href="/#features" className="hover:text-brand-600 dark:hover:text-white transition-colors">Features</a>
          <a href="/#dmml" className="hover:text-brand-600 dark:hover:text-white transition-colors">DMML</a>
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <>
              <Link
                to={user.role === 'admin' ? '/admin' : '/customer'}
                className="btn-secondary text-sm py-2 px-3.5"
              >
                <LayoutDashboard className="w-4 h-4" />
                {user.role === 'admin' ? 'Admin Portal' : 'My Portal'}
              </Link>
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-rose-500 hover:border-rose-300 dark:hover:border-rose-900 transition-colors"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="text-sm font-medium text-slate-700 dark:text-zinc-200 hover:text-brand-600 px-3 py-2">
                Student Login
              </Link>
              <Link to="/admin/login" className="btn-primary text-sm py-2 px-4">
                Organizer Login
              </Link>
            </>
          )}
        </div>

        <button
          onClick={() => setOpen(!open)}
          className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-zinc-800"
          aria-label="Menu"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-4 space-y-3">
          <Link onClick={() => setOpen(false)} to="/" className="block py-1.5 text-sm font-medium">Home</Link>
          <Link onClick={() => setOpen(false)} to="/events" className="block py-1.5 text-sm font-medium">Explore Events</Link>
          <a onClick={() => setOpen(false)} href="/#how-it-works" className="block py-1.5 text-sm font-medium">How It Works</a>
          <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2">
            <button onClick={toggleTheme} className="btn-secondary text-sm py-2 px-3">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {user ? (
              <Link onClick={() => setOpen(false)} to={user.role === 'admin' ? '/admin' : '/customer'} className="btn-primary flex-1 text-sm py-2">
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link onClick={() => setOpen(false)} to="/login" className="btn-secondary flex-1 text-sm py-2">Student</Link>
                <Link onClick={() => setOpen(false)} to="/admin/login" className="btn-primary flex-1 text-sm py-2">Organizer</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
