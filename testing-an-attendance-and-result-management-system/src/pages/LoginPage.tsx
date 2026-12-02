import React, { useState } from 'react';
import { ShieldCheck, Sun, Moon, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { apiClient } from '../services/api.ts';

const DEMO_ROLES = [
  { label: 'Super Administrator', email: 'admin@arms-qa.edu', scope: 'Full institutional & QA governance' },
  { label: 'Department Administrator', email: 'deptadmin@arms-qa.edu', scope: '5CSE24 departments, students, exams & reports' },
  { label: 'Faculty (Preetheshnaatha S R)', email: 'faculty@arms-qa.edu', scope: '5CSE24 Advisor · ML & MLL attendance & marks' },
  { label: 'Student (SRN 24SUUBECS1388)', email: 'student@arms-qa.edu', scope: 'NUTHAN GOWDA S P · Personal attendance & marksheets' },
  { label: 'Software Tester', email: 'tester@arms-qa.edu', scope: 'Test cases, live automation, defects & reports' },
];

export function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('admin@arms-qa.edu');
  const [password, setPassword] = useState('DemoPass@2026');
  const [fullName, setFullName] = useState('');
  const [roleSlug, setRoleSlug] = useState<'student' | 'faculty' | 'tester'>('student');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [issuedCodeHint, setIssuedCodeHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await login(email, password);
      addToast('success', 'Signed in successfully.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickRole = async (demoEmail: string) => {
    setErrorMsg('');
    setEmail(demoEmail);
    setPassword('DemoPass@2026');
    setLoading(true);
    try {
      await login(demoEmail, 'DemoPass@2026');
      addToast('success', `Signed in as ${demoEmail}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await apiClient.post('/auth/register', {
        full_name: fullName,
        email,
        password,
        role_slug: roleSlug,
      });
      addToast('success', 'Account registered. Sign in with your new credentials.');
      setMode('login');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await apiClient.post<{ message: string; resetCode?: string }>('/auth/forgot-password', { email });
      if (res.resetCode) setIssuedCodeHint(res.resetCode);
      addToast('info', res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not request reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await apiClient.post('/auth/reset-password', { email, resetCode, newPassword });
      addToast('success', 'Password reset completed. Please sign in.');
      setMode('login');
      setIssuedCodeHint('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden">
      <img
        src="/assets/aistudio/image_0ad127c4.png"
        alt="University campus architecture"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 w-full h-full object-cover object-center opacity-25 dark:opacity-18"
      />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-slate-50/88 via-slate-50/82 to-slate-100/92 dark:from-slate-950/88 dark:via-slate-950/84 dark:to-slate-950/94" />

      <header className="relative z-10 h-16 px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span className="font-display font-bold text-base tracking-tight">
            Testing an Attendance and Result Management System
          </span>
        </div>
        <button
          onClick={toggleTheme}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Auth Form */}
          <div className="lg:col-span-7 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4 mb-6">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Reset Password'}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Role-based JWT authentication · Protected academic &amp; QA endpoints
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setErrorMsg(''); }}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors ${mode === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('register'); setErrorMsg(''); }}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors ${mode === 'register' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
                  >
                    Register
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('reset'); setErrorMsg(''); }}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors ${mode === 'reset' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
                  >
                    Reset
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="mb-4 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Institutional Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="admin@arms-qa.edu"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Authenticating...' : 'Sign In to Workspace'}
                  </button>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      placeholder="Priya Nair"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Account Role
                      </label>
                      <select
                        value={roleSlug}
                        onChange={(e) => setRoleSlug(e.target.value as 'student' | 'faculty' | 'tester')}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        <option value="student">Student</option>
                        <option value="faculty">Faculty</option>
                        <option value="tester">Software Tester</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password (minimum 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Registering...' : 'Register Account'}
                  </button>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleCompleteReset} className="space-y-4">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Account Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestReset}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Get Reset Code
                    </button>
                  </div>
                  {issuedCodeHint && (
                    <div className="px-3.5 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-300">
                      Generated Reset Code (sandbox verification): <span className="font-mono font-semibold">{issuedCodeHint}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Reset Code
                      </label>
                      <input
                        type="text"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
                  >
                    Reset Password
                  </button>
                </form>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <span>24-Table Relational Database</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>scrypt Password Hashing</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>Failed Attempt Lockout Protection</span>
            </div>
          </div>

          {/* Right: Quick-Switch Demo Role Buttons */}
          <div className="lg:col-span-5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between shadow-sm">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Quick-Switch Role Access
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
                Select any institutional or QA role below to authenticate with seeded credentials (<span className="font-mono">DemoPass@2026</span>) and inspect role-protected permissions.
              </p>

              <div className="space-y-2.5">
                {DEMO_ROLES.map((role) => (
                  <button
                    key={role.email}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickRole(role.email)}
                    className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {role.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {role.email} · {role.scope}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              All actions are verified against server-side RBAC middleware and recorded in immutable audit logs.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
