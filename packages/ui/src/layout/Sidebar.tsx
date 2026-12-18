import React from 'react';
import { BrandMark } from './BrandMark';

type IconProps = { className?: string };

export type HaccpMode = 'full' | 'simple';

export function Sidebar({
  pathname,
  mode = 'full',
  mobileOpen = false,
  onNavigate,
}: {
  pathname?: string;
  mode?: HaccpMode;
  mobileOpen?: boolean;
  onNavigate?: () => void;
} = {}) {
  const groups = NAV_GROUPS[mode];
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-border bg-card transition-transform duration-200 ease-out lg:static lg:z-auto lg:translate-x-0 lg:transition-none print:hidden ${
        mobileOpen ? 'translate-x-0 shadow-card-hover' : '-translate-x-full'
      }`}
    >
      <div className="flex items-center gap-3 px-5 pb-4 pt-5">
        <BrandMark />
        <div className="min-w-0">
          <p className="truncate text-base font-semibold leading-tight tracking-tight text-foreground">ComplyFood</p>
          <p className="truncate text-xs text-muted-foreground">Food-safety compliance</p>
        </div>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
                const IconCmp = icons[item.icon];
                return (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <IconCmp className={active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'} />
                      <span>{item.label}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-4">
        <div className="rounded-2xl bg-muted/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">HACCP mode</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            {mode === 'simple' ? 'Simplified' : 'Full'}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {mode === 'simple' ? 'Set for small businesses.' : 'Set for bigger businesses.'}
          </p>
          <a
            href="/simple-haccp"
            onClick={onNavigate}
            className="mt-2.5 inline-flex text-xs font-semibold text-primary transition hover:text-primary/80"
          >
            {mode === 'simple' ? 'Open plan and setup' : 'Set up simplified HACCP'}
          </a>
        </div>
        <p className="mt-3 px-1 text-[11px] text-muted-foreground">Works offline · Data stays on this PC</p>
      </div>
    </aside>
  );
}

const Icon = ({ path, className }: { path: React.ReactNode; className?: string }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`shrink-0 ${className ?? ''}`}
    aria-hidden="true"
  >
    {path}
  </svg>
);

const icons = {
  dashboard: (p: IconProps) => <Icon {...p} path={<><rect width="7" height="9" x="3" y="3" rx="1" /><rect width="7" height="5" x="14" y="3" rx="1" /><rect width="7" height="9" x="14" y="12" rx="1" /><rect width="7" height="5" x="3" y="16" rx="1" /></>} />,
  dailyChecks: (p: IconProps) => <Icon {...p} path={<><rect width="8" height="4" x="8" y="2" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></>} />,
  logs: (p: IconProps) => <Icon {...p} path={<><path d="M8 2v4M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></>} />,
  checklists: (p: IconProps) => <Icon {...p} path={<><path d="M11 12H3M16 6H3M16 18H3M18 9l3 3-3 3" /></>} />,
  supermode: (p: IconProps) => <Icon {...p} path={<><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" /></>} />,
  reports: (p: IconProps) => <Icon {...p} path={<><path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3" /></>} />,
  documents: (p: IconProps) => <Icon {...p} path={<><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" /></>} />,
  compliance: (p: IconProps) => <Icon {...p} path={<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>} />,
  simple: (p: IconProps) => <Icon {...p} path={<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="m8 12 3 3 5-5" /></>} />,
  settings: (p: IconProps) => <Icon {...p} path={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>} />,
  demo: (p: IconProps) => <Icon {...p} path={<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18M3 15h18M9 3v18" /></>} />,
} as const;

type NavItem = { href: string; label: string; icon: keyof typeof icons };
type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: Record<HaccpMode, NavGroup[]> = {
  full: [
    {
      label: 'Daily work',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
        { href: '/daily-checks', label: 'Daily Checks', icon: 'dailyChecks' },
        { href: '/logs', label: 'Daily Logs', icon: 'logs' },
        { href: '/checklists', label: 'Checklists', icon: 'checklists' },
      ],
    },
    {
      label: 'Records',
      items: [
        { href: '/documents', label: 'Documents', icon: 'documents' },
        { href: '/reports', label: 'Reports', icon: 'reports' },
        { href: '/compliance', label: 'EU Compliance', icon: 'compliance' },
      ],
    },
    {
      label: 'Business',
      items: [{ href: '/settings', label: 'Settings', icon: 'settings' }],
    },
  ],
  simple: [
    {
      label: 'Daily work',
      items: [
        { href: '/simple-haccp', label: 'Today’s check', icon: 'simple' },
        { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
        { href: '/logs', label: 'Daily Logs', icon: 'logs' },
      ],
    },
    {
      label: 'Records',
      items: [
        { href: '/documents', label: 'Documents', icon: 'documents' },
        { href: '/reports', label: 'Reports', icon: 'reports' },
        { href: '/compliance', label: 'EU Compliance', icon: 'compliance' },
      ],
    },
    {
      label: 'Business',
      items: [{ href: '/settings', label: 'Settings', icon: 'settings' }],
    },
  ],
};
