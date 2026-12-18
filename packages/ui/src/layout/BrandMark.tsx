import React from 'react';

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ${className}`}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2 4 6v6c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6l-8-4Z" />
        <path d="M8.2 6.8v3.1a1.2 1.2 0 0 0 2.4 0V6.8M9.4 6.8v9.9" />
        <path d="M15.6 6.8c1.2 1.4 1.2 4 0 5.5l-.7.7v3.7h-1.3V6.8h2Z" />
      </svg>
    </span>
  );
}
