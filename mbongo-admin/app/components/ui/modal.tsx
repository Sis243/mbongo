'use client';

import type { ReactNode } from 'react';

interface DialogProps {
  open: boolean;
  children?: ReactNode;
}

export function Dialog({ open, children }: DialogProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm bg-black/40">
      {children}
    </div>
  );
}
