'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { Organization, User } from '@complyfood/shared';
import { apiGet } from '../../lib/api';
import { LogoutButton } from './logout-button';

const PAGE_TITLES: Array<[string, string]> = [
  ['/dashboard', 'Dashboard'],
  ['/daily-checks', 'Daily Checks'],
  ['/logs', 'Daily Logs'],
  ['/checklists', 'Checklists'],
  ['/documents', 'Documents'],
  ['/reports', 'Reports'],
  ['/compliance', 'EU Compliance'],
  ['/settings', 'Settings'],
  ['/simple-haccp', 'Simplified HACCP'],
  ['/supermode', 'Supermode'],
  ['/demo', 'Demo data'],
];

function pageTitle(pathname: string | null) {
  if (!pathname) return '';
  const match = PAGE_TITLES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
  return match?.[1] ?? '';
}

export function AppHeader() {
  const pathname = usePathname();
  const [orgName, setOrgName] = useState('');
  const [userEmail, setUserEmail] = useState('');

  useEffect(() => {
    let active = true;
    apiGet<Organization>('/organizations/me')
      .then((org) => {
        if (active) setOrgName(org.name);
      })
      .catch(() => {});
    apiGet<User>('/users/me')
      .then((user) => {
        if (active) setUserEmail(user.email);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const title = pageTitle(pathname);

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/80 px-4 backdrop-blur sm:px-6 print:hidden">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => window.dispatchEvent(new Event('complyfood:menu'))}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground transition hover:bg-muted focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/10 lg:hidden"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="min-w-0">
          {title ? <p className="truncate text-sm font-semibold text-foreground">{title}</p> : null}
          {orgName ? <p className="truncate text-xs text-muted-foreground">{orgName}</p> : null}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {userEmail ? (
          <span className="hidden max-w-[14rem] truncate text-sm text-muted-foreground sm:inline">{userEmail}</span>
        ) : null}
        <LogoutButton />
      </div>
    </header>
  );
}
