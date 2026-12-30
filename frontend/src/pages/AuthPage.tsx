import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail, User, Building2, ArrowRight } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';

interface AuthPageProps {
  portal: 'admin' | 'customer';
  defaultMode?: 'login' | 'register';
}

export function AuthPage({ portal, defaultMode = 'login' }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [inviteRequired, setInviteRequired] = useState(false);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { login, register, completeOAuthLogin } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string })?.from;
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (portal === 'admin') {
      api
        .get<{ invite_code_required?: boolean }>('/auth/admin-bootstrap-status')
        .then((r) => setInviteRequired(Boolean(r.data?.invite_code_required)))
        .catch(() => {});
    }
  }, [portal]);

  // Handle Google OAuth redirect back to /admin/login (reads fragment # first, search ? fallback)
  useEffect(() => {
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(location.search);
    const gToken = hashParams.get('google_token') || searchParams.get('google_token');
    const gError = searchParams.get('google_error') || hashParams.get('google_error');
    if (gToken) {
      // Clear token from URL bar immediately
      window.history.replaceState({}, document.title, location.pathname);
      completeOAuthLogin(gToken).then((profile) => {
        if (profile && (profile.role === 'admin' || profile.role === 'organizer' || profile.role === 'superadmin')) {
          showToast(`Signed in with Google as ${profile.full_name}!`, 'success');
          navigate('/admin', { replace: true });
        } else {
          showToast('Google authentication succeeded, but no valid organizer profile could be loaded.', 'error');
        }
      });
    } else if (gError) {
      showToast(gError, 'error');
      navigate(location.pathname, { replace: true });
    }
  }, [location.search, location.hash]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const { data } = await api.get<{ auth_url: string }>('/auth/google/start');
      window.location.href = data.auth_url;
    } catch (err: any) {
      showToast(err.message || 'Could not start Google Sign-In.', 'error');
      setGoogleLoading(false);
    }
  };

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const user = await login(email, password);
        showToast(`Welcome back, ${user.full_name}!`, 'success');
        if (from) {
          navigate(from, { replace: true });
        } else {
          navigate(user.role === 'admin' ? '/admin' : '/customer', { replace: true });
        }
      } else {
        if (password !== confirmPassword) {
          showToast('Passwords do not match.', 'error');
          setSubmitting(false);
          return;
        }
        const user = await register({
          full_name: fullName,
          email,
          password,
          confirm_password: confirmPassword,
          role: portal,
          organization_name: portal === 'admin' ? orgName : undefined,
          invite_code: portal === 'admin' && inviteCode.trim() ? inviteCode.trim() : undefined,
          biometric_consent: consent,
        });
        showToast('Account created successfully!', 'success');
        navigate(user.role === 'admin' ? '/admin' : '/customer', { replace: true });
      }
    } catch (err: any) {
      showToast(err.message || 'Authentication failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const isAdmin = portal === 'admin';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-[#09090b]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-block">
            <Logo size="lg" />
          </Link>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            {isAdmin ? 'Organizer & Event Administrator Portal' : 'Student & Attendee Photo Portal'}
          </p>
        </div>

        <div className="card-surface p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`py-2 text-sm font-medium rounded-lg transition-all ${
                mode === 'login' ? 'bg-white dark:bg-zinc-800 shadow text-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`py-2 text-sm font-medium rounded-lg transition-all ${
                mode === 'register' ? 'bg-white dark:bg-zinc-800 shadow text-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="input-field pl-10"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="input-field pl-10"
                />
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Confirm Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="input-field pl-10"
                    />
                  </div>
                </div>

                {isAdmin && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        Organization / College Name
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={orgName}
                          onChange={(e) => setOrgName(e.target.value)}
                          placeholder="e.g., MLR Institute of Technology"
                          className="input-field pl-10"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        Invitation Code {inviteRequired ? '*' : '(optional)'}
                      </label>
                      <input
                        type="text"
                        required={inviteRequired}
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        placeholder="EL-XXXXXXXX-XXXXXXXX"
                        className="input-field font-mono text-xs"
                      />
                    </div>
                  </>
                )}

                {!isAdmin && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>I consent to temporary facial feature processing when I upload a selfie to search event photos.</span>
                  </label>
                )}
              </>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {isAdmin && (
            <>
              <div className="relative flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-200 dark:bg-zinc-800" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">or</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-zinc-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
                className="w-full inline-flex items-center justify-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-slate-100 transition-all shadow-sm disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                </svg>
                {googleLoading ? 'Redirecting to Google...' : 'Continue with Google'}
              </button>
            </>
          )}
        </div>

        <div className="text-center text-xs text-slate-500 dark:text-zinc-400">
          <Link to="/" className="hover:text-brand-500">← Back to Home</Link>
        </div>
      </div>
    </div>
  );
}
