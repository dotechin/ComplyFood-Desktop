'use client';

import { useRouter } from 'next/navigation';
import { clearAuthToken } from '../../lib/api';
import { LogoutIcon } from '../../components/icon-button';

export function LogoutButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        clearAuthToken();
        router.push('/login');
        router.refresh();
      }}
      className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-muted-foreground transition hover:border-primary/30 hover:bg-accent hover:text-accent-foreground focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/10"
    >
      <LogoutIcon />
      <span className="hidden sm:inline">Log out</span>
    </button>
  );
}
