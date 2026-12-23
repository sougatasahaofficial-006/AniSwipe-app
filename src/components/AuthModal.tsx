import { type FormEvent, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Modal } from './ui';
import { supabase } from '../lib/supabase';

const field = 'glass mt-1 w-full rounded-2xl px-4 py-3 outline-none focus:border-purple-400';

type AuthModalProps = {
  onClose: () => void;
  initialRecovery?: boolean;
};

export default function AuthModal({ onClose, initialRecovery = false }: AuthModalProps) {
  const [signUp, setSignUp] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [isRecovery, setIsRecovery] = useState(initialRecovery);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const switchMode = (next: boolean) => {
    setSignUp(next);
    setResetMode(false);
    setShowPassword(false);
    setError('');
    setNotice('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setError('');
    setNotice('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    if (signUp && password.length < 6) return setError('Use at least 6 characters for your password.');

    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      const { data, error } = signUp
        ? await supabase.auth.signUp({
            ...credentials,
            options: { emailRedirectTo: `${window.location.origin}/confirmed.html` },
          })
        : await supabase.auth.signInWithPassword(credentials);
      if (error) setError(error.message);
      else if (data.session) return onClose();
      else
        setNotice(
          'Check your email for a confirmation link. If you already have an account, sign in instead.'
        );
    } catch {
      setError('Could not reach the server. Check your connection and retry.');
    }
    setBusy(false);
  };

  const sendResetEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setError('');
    setNotice('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      return setError('Enter your account email address first.');
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) setError(error.message);
      else setNotice('Reset link sent! Check your inbox (and spam folder).');
    } catch {
      setError('Could not reach the server. Check your connection and retry.');
    }
    setBusy(false);
  };

  const updatePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setError('');
    setNotice('');
    if (newPassword.length < 6) {
      return setError('Use at least 6 characters for your new password.');
    }
    if (newPassword !== confirmPassword) {
      return setError('Passwords do not match.');
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) setError(error.message);
      else {
        setNotice('Password updated! You can now continue using AniSwipe.');
        setIsRecovery(false);
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(onClose, 1500);
      }
    } catch {
      setError('Could not reach the server. Check your connection and retry.');
    }
    setBusy(false);
  };

  const signInWithGoogle = async () => {
    if (!supabase || busy) return;
    setError('');
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  };

  if (isRecovery) {
    return (
      <Modal onClose={onClose}>
        <h2 className="text-xl font-bold">Set a new password</h2>
        <p className="text-sm text-white/60">Enter a new password for your AniSwipe account.</p>

        <form onSubmit={updatePassword} noValidate className="space-y-3">
          <label className="block text-sm">
            New Password
            <div className="relative mt-1">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="glass w-full rounded-2xl px-4 py-3 pr-11 outline-none focus:border-purple-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white/90"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <label className="block text-sm">
            Confirm New Password
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={field}
            />
          </label>

          {error && (
            <p role="alert" className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-2 text-sm text-rose-200">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-2xl border border-teal-400/40 bg-teal-500/15 px-4 py-2 text-sm text-teal-100">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="on flex w-full items-center justify-center gap-2 rounded-full py-3 font-bold disabled:opacity-60"
          >
            {busy && <Loader2 size={18} className="animate-spin" />}
            Update Password
          </button>
        </form>
      </Modal>
    );
  }

  if (resetMode) {
    return (
      <Modal onClose={onClose}>
        <h2 className="text-xl font-bold">Reset your password</h2>
        <p className="text-sm text-white/60">We will send a password recovery link to your email.</p>

        <form onSubmit={sendResetEmail} noValidate className="space-y-3">
          <label className="block text-sm">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={field}
            />
          </label>

          {error && (
            <p role="alert" className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-2 text-sm text-rose-200">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-2xl border border-teal-400/40 bg-teal-500/15 px-4 py-2 text-sm text-teal-100">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="on flex w-full items-center justify-center gap-2 rounded-full py-3 font-bold disabled:opacity-60"
          >
            {busy && <Loader2 size={18} className="animate-spin" />}
            Send Reset Link
          </button>
        </form>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setResetMode(false);
            setError('');
            setNotice('');
          }}
          className="mt-2 w-full text-center text-sm text-white/60 hover:text-white disabled:opacity-60"
        >
          Back to Sign In
        </button>
      </Modal>
    );
  }

  return (
    <Modal onClose={onClose}>
      <h2 className="text-xl font-bold">{signUp ? 'Create your account' : 'Welcome back'}</h2>
      <p className="text-sm text-white/60">Back up your list and use it on any device.</p>

      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => switchMode(false)} className={`pill ${signUp ? '' : 'on'}`}>
          Sign In
        </button>
        <button type="button" disabled={busy} onClick={() => switchMode(true)} className={`pill ${signUp ? 'on' : ''}`}>
          Create Account
        </button>
      </div>

      <form onSubmit={submit} noValidate className="space-y-3">
        <label className="block text-sm">
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          Password
          <div className="relative mt-1">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={signUp ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="glass w-full rounded-2xl px-4 py-3 pr-11 outline-none focus:border-purple-400"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white/90"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>

        {!signUp && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setResetMode(true);
                setError('');
                setNotice('');
              }}
              className="text-xs text-purple-300 hover:underline disabled:opacity-60"
            >
              Forgot password?
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-2 text-sm text-rose-200">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-2xl border border-teal-400/40 bg-teal-500/15 px-4 py-2 text-sm text-teal-100">
            {notice}
          </p>
        )}

        <button type="submit" disabled={busy} className="on flex w-full items-center justify-center gap-2 rounded-full py-3 font-bold disabled:opacity-60">
          {busy && <Loader2 size={18} className="animate-spin" />}
          {signUp ? 'Create Account' : 'Sign In'}
        </button>
      </form>

      <div className="my-1 flex items-center gap-3 text-xs text-white/40">
        <span className="h-px flex-1 bg-white/15" />
        OR
        <span className="h-px flex-1 bg-white/15" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={signInWithGoogle}
        className="glass flex w-full items-center justify-center gap-2.5 rounded-full py-3 font-semibold text-white hover:bg-white/10 disabled:opacity-60"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.83z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
          <path fill="#FBBC05" d="M5.28 14.3a7.18 7.18 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4-3.1z" />
          <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z" />
        </svg>
        Continue with Google
      </button>
    </Modal>
  );
}