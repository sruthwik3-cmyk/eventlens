import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail, User, Building2, KeyRound, ArrowRight } from 'lucide-react';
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
  const [consent, setConsent] = useState(false);
  const [inviteRequired, setInviteRequired] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string })?.from;

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (portal === 'admin') {
      api
        .get('/auth/admin-bootstrap-status')
        .then((res) => setInviteRequired(Boolean(res.data.invite_code_required)))
        .catch(() => setInviteRequired(true));
    }
  }, [portal]);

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
          invite_code: portal === 'admin' ? inviteCode : undefined,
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
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={orgName}
                          onChange={(e) => setOrgName(e.target.value)}
                          placeholder="e.g., MLR Institute of Technology"
                          className="input-field pl-10"
                        />
                      </div>
                    </div>

                    {inviteRequired ? (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                          Organizer Invite Code
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value)}
                            placeholder="Required for additional admins"
                            className="input-field pl-10"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
                        Initial setup mode: the first organizer account does not require an invite code.
                      </p>
                    )}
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
        </div>

        <div className="text-center text-xs text-slate-500 dark:text-zinc-400 space-x-3">
          {isAdmin ? (
            <Link to="/login" className="hover:text-brand-500">Looking for Student Login?</Link>
          ) : (
            <Link to="/admin/login" className="hover:text-brand-500">Event Organizer Login?</Link>
          )}
          <span>·</span>
          <Link to="/" className="hover:text-brand-500">Back to Home</Link>
        </div>
      </div>
    </div>
  );
}
