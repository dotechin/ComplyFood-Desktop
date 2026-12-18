'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SimpleHaccpProfile } from '@complyfood/shared';
import { Sidebar } from '@complyfood/ui';
import { apiGet } from '../../lib/api';

export function SidebarNav() {
  const pathname = usePathname();
  const [mode, setMode] = useState<'full' | 'simple'>('full');
  const [open, setOpen] = useState(false);

  // One sidebar for both HACCP modes. It switches to the simplified set
  // automatically when a Simple HACCP setup exists for this business.
  useEffect(() => {
    let active = true;
    const load = () => {
      apiGet<SimpleHaccpProfile | null>('/simple-haccp/profile')
        .then((profile) => {
          if (active) setMode(profile ? 'simple' : 'full');
        })
        .catch(() => {
          if (active) setMode('full');
        });
    };
    const openMenu = () => setOpen(true);
    load();
    window.addEventListener('complyfood:menu', openMenu);
    window.addEventListener('complyfood:mode-changed', load);
    return () => {
      active = false;
      window.removeEventListener('complyfood:menu', openMenu);
      window.removeEventListener('complyfood:mode-changed', load);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-foreground/20 lg:hidden"
        />
      ) : null}
      <Sidebar
        pathname={pathname ?? undefined}
        mode={mode}
        mobileOpen={open}
        onNavigate={() => setOpen(false)}
      />
    </>
  );
}
