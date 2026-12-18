'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loginSchema } from '@complyfood/shared';
import { BrandMark, Button, TextField } from '@complyfood/ui';
import { getApiUrl, setAuthToken } from '../../../lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      setError(result.error.errors[0].message);
      return;
    }
    setLoading(true);
    const url = getApiUrl('/auth/login');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message || `Login failed (HTTP ${res.status} from ${url})`);
        return;
      }
      const { accessToken } = await res.json();
      setAuthToken(accessToken);
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError(`Cannot reach the API at ${url}. Is the backend running?`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-3xl border border-border/70 bg-card p-8 shadow-card-hover sm:p-10">
      <div className="mb-8 flex items-center gap-3">
        <BrandMark />
        <div>
          <p className="text-base font-semibold leading-tight tracking-tight text-foreground">ComplyFood</p>
          <p className="text-xs text-muted-foreground">Food-safety compliance</p>
        </div>
      </div>

      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Welcome back</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Sign in to your compliance dashboard.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <TextField
          data-lpignore="true"
          id="email"
          label="Email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@restaurant.com"
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
          }
        />

        <TextField
          data-lpignore="true"
          id="password"
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          labelAction={
            <button
              type="button"
              onClick={() => router.push('/forgot-password')}
              className="text-xs font-medium text-primary transition hover:text-primary/80"
            >
              Forgot password?
            </button>
          }
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          }
        />

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 px-3.5 py-3 text-sm text-danger">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <Button type="submit" fullWidth disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-8 border-t border-border pt-6 text-center text-sm text-muted-foreground">
        New to ComplyFood?{' '}
        <button
          type="button"
          onClick={() => router.push('/register')}
          className="font-medium text-primary transition hover:text-primary/80"
        >
          Create an organization account
        </button>
      </div>
    </div>
  );
}
