/**
 * Barrel re-export — backward-compatible shim over the shadcn/ui component suite.
 * New code should import directly from the specific component file instead.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';

export { Button, buttonVariants } from './ui/button';
export type { ButtonProps } from './ui/button';

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from './ui/card';

export { Badge, badgeVariants } from './ui/badge';
export type { BadgeProps } from './ui/badge';

export { Input } from './ui/input';
export type { InputProps } from './ui/input';

export { Textarea } from './ui/textarea';
export type { TextareaProps } from './ui/textarea';

export {
  Dialog as RadixDialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from './ui/dialog';

export { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell, TableCaption } from './ui/table';

export { Select } from './ui/select';

/* ── Simple overlay Dialog — backward-compatible shim for existing pages ── */
export function Dialog({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-4 py-6">
      {children}
    </div>
  );
}

/* ── IconButton — thin wrapper kept for existing callers ── */
export function IconButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(
        'inline-grid h-10 w-10 place-items-center rounded-md border border-border bg-card text-card-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
