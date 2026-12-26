import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { firebasePublicConfig } from '../lib/firebase';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/constants';
import { CheckCircle2, ShieldCheck, Database, KeyRound, Mail, RefreshCw, LogOut } from 'lucide-react';

const CAMPUS_IMAGE_SRC = '/src/assets/images/auth_medical_campus_1798253022428.jpg';

export function AuthScreen() {
  const {
    user,
    member,
    authError,
    signInGoogle,
    signInEmail,
    registerEmail,
    resetPassword,
    resendVerification,
    refreshProfile,
    logout,
  } = useAuth();

  const [tab, setTab] = useState<'signin' | 'register' | 'reset' | 'setup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogle = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await signInGoogle();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Google sign-in failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      if (tab === 'signin') {
        await signInEmail(email, password);
      } else if (tab === 'register') {
        if (!name.trim()) throw new Error('Enter your full name.');
        await registerEmail(name, email, password);
        setFeedback({
          tone: 'success',
          text: 'Account created. A verification email has been sent — verify your inbox before accessing the workspace.',
        });
      } else if (tab === 'reset') {
        await resetPassword(email);
        setFeedback({ tone: 'success', text: 'Password reset link sent to your email address.' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication error.';
      if (msg.includes('operation-not-allowed')) {
        setFeedback({
          tone: 'info',
          text: 'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In or enable Email/Password under Authentication → Sign-in method.',
        });
      } else {
        setFeedback({ tone: 'error', text: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // State: Signed in but email not verified yet
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8">
          <div className="flex items-center gap-2 text-[#1d4ed8] mb-3">
            <Mail className="w-5 h-5" />
            <span className="text-sm font-semibold">Verify your email</span>
          </div>
          <h1 className="text-xl font-semibold text-slate-900">Confirm {user.email}</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            MedTravel Intelligence enforces verified email identities before granting access to Firestore research data,
            financial assumptions, or document storage.
          </p>
          {feedback && (
            <p className={`mt-4 text-sm px-3 py-2 rounded border ${feedback.tone === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-blue-50 border-blue-200 text-blue-900'}`}>
              {feedback.text}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await refreshProfile();
                setFeedback({ tone: 'info', text: 'Verification status checked.' });
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              I have verified
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerification();
                setFeedback({ tone: 'success', text: 'Verification email re-sent.' });
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Resend link
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // State: Signed in and verified, awaiting role assignment by Founder 1 or deactivated
  if (user && member && (member.role === 'pending' || member.status === 'deactivated')) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8">
          <div className="flex items-center gap-2 text-[#0f1b2e] mb-3">
            <ShieldCheck className="w-5 h-5" />
            <span className="text-sm font-semibold">
              {member.status === 'deactivated' ? 'Account Deactivated' : 'Access Pending Approval'}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{member.displayName}</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {member.status === 'deactivated'
              ? 'This account has been deactivated by a workspace administrator. Contact Founder 1 if access should be restored.'
              : `Your verified account (${user.email}) is registered in the workspace directory. Ask Founder 1 (${BOOTSTRAP_ADMIN_EMAIL}) to assign your team role (Founder 2, Co-founder, Researcher, or Investor) under Team Management.`}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Check Access Status
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa] grid lg:grid-cols-12">
      {/* Left Brand / Architectural Visual Panel */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative bg-[#0b1528] text-white flex-col justify-between overflow-hidden">
        {!imgFailed ? (
          <img
            src={CAMPUS_IMAGE_SRC}
            alt="Modern international hospital campus architecture"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0b1528] via-[#132544] to-[#0b2e3d]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#081121] via-[#0b1528]/65 to-[#0b1528]/40" />

        <div className="relative z-10 p-10">
          <div className="text-lg font-semibold tracking-tight">MedTravel Intelligence</div>
          <p className="mt-1 text-sm text-slate-300">Cross-border healthcare validation workspace</p>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight leading-tight text-balance">
            Evidence-first validation for international patient coordination to India.
          </h1>
          <p className="mt-4 text-sm text-slate-200 leading-relaxed">
            Built for founders, researchers, and investors to test demand, model unit economics, manage hospital
            partnerships, and audit every assumption with zero fabricated metrics.
          </p>
          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-xs">
            <div>
              <div className="font-mono font-semibold text-white text-sm">15 Modules</div>
              <div className="mt-1 text-slate-300">Research to investor PDF</div>
            </div>
            <div>
              <div className="font-mono font-semibold text-white text-sm">5 Perspectives</div>
              <div className="mt-1 text-slate-300">Gemini server analysis</div>
            </div>
            <div>
              <div className="font-mono font-semibold text-white text-sm">Zero-Trust</div>
              <div className="mt-1 text-slate-300">Role-based access</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication & Setup Panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden mb-8">
            <div className="text-xl font-semibold tracking-tight text-slate-900">MedTravel Intelligence</div>
            <p className="text-sm text-slate-600">Startup Research, Validation &amp; Investor Workspace</p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg mb-6">
            {(
              [
                ['signin', 'Sign In'],
                ['register', 'Register'],
                ['reset', 'Reset'],
                ['setup', 'Firebase Setup'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setFeedback(null);
                }}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'setup' ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <Database className="w-4 h-4 text-[#1d4ed8]" />
                <h2 className="text-base font-semibold">Connected Firebase Backend</h2>
              </div>
              <div className="space-y-2 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-md p-3 text-slate-700">
                <div><span className="text-slate-500">projectId:</span> <span className="font-medium text-slate-900">{firebasePublicConfig.projectId}</span></div>
                <div><span className="text-slate-500">databaseId:</span> <span className="font-medium text-slate-900 break-all">{firebasePublicConfig.firestoreDatabaseId}</span></div>
                <div><span className="text-slate-500">storageBucket:</span> <span className="font-medium text-slate-900 break-all">{firebasePublicConfig.storageBucket}</span></div>
                <div><span className="text-slate-500">bootstrapAdmin:</span> <span className="font-medium text-slate-900">{BOOTSTRAP_ADMIN_EMAIL}</span></div>
              </div>
              <ul className="space-y-2 text-xs text-slate-600">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Firestore rules deployed with role-based access, PII isolation, and append-only audit logs.</span>
                </li>
                <li className="flex items-start gap-2">
                  <KeyRound className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <span>
                    Google Sign-In works immediately. To enable Email/Password logins, turn on Email/Password inside
                    Firebase Console → Authentication → Sign-in method.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <span>
                    Configure <code className="font-mono">GEMINI_API_KEY</code> and optional{' '}
                    <code className="font-mono">FIRECRAWL_API_KEY</code> as server-side environment secrets (never
                    client <code className="font-mono">VITE_</code> variables).
                  </span>
                </li>
              </ul>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
              <h2 className="text-xl font-semibold text-slate-900">
                {tab === 'signin'
                  ? 'Sign in to workspace'
                  : tab === 'register'
                    ? 'Create team account'
                    : 'Reset your password'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {tab === 'signin'
                  ? 'Authenticate with your verified account to sync live research and financial models.'
                  : tab === 'register'
                    ? 'New accounts start in Pending status until assigned a role by Founder 1.'
                    : 'Enter your registered email to receive a password reset link.'}
              </p>

              {(feedback || authError) && (
                <div
                  className={`mt-4 text-sm px-3 py-2.5 rounded-md border ${
                    feedback?.tone === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : feedback?.tone === 'info'
                        ? 'bg-blue-50 border-blue-200 text-blue-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {feedback?.text || authError}
                </div>
              )}

              {tab === 'signin' && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGoogle}
                    className="mt-5 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                    Continue with Google
                  </button>
                  <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>or with email</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                </>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {tab === 'register' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Work email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                {tab !== 'reset' && (
                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#0f1b2e] rounded-md hover:bg-[#16253e] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Processing...'
                    : tab === 'signin'
                      ? 'Sign In'
                      : tab === 'register'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                </button>
              </form>
            </div>
          )}

          <p className="mt-6 text-xs text-slate-500 leading-relaxed">
            Compliance notice: MedTravel Intelligence is a business research and coordination workspace only. Do not
            upload patient-identifiable medical records or protected health information.
          </p>
        </div>
      </div>
    </div>
  );
}
