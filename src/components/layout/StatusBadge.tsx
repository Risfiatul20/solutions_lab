import type { ReactNode } from 'react';
import type { Tone } from '@/store/useDemoStore';
import { cn } from '@/lib/utils';

export const TONE_BADGE_CLASS: Record<Tone, string> = {
  emerald: 'border-success/30 bg-success/10 text-success',
  amber: 'border-warning/30 bg-warning/10 text-warning',
  rose: 'border-destructive/30 bg-destructive/10 text-destructive',
  cyan: 'border-info/30 bg-info/10 text-info',
  slate: 'border-border bg-muted text-muted-foreground',
};

export const TONE_TEXT_CLASS: Record<Tone, string> = {
  emerald: 'text-success',
  amber: 'text-warning',
  rose: 'text-destructive',
  cyan: 'text-info',
  slate: 'text-muted-foreground',
};

export const TONE_DOT_CLASS: Record<Tone, string> = {
  emerald: 'bg-success',
  amber: 'bg-warning',
  rose: 'bg-destructive',
  cyan: 'bg-info',
  slate: 'bg-muted-foreground',
};

export const TONE_GLOW_CLASS: Record<Tone, string> = {
  emerald: 'glow-emerald',
  amber: 'glow-amber',
  rose: 'glow-rose',
  cyan: 'glow-cyan',
  slate: '',
};

export function ToneBadge({
  tone,
  children,
  pulse = false,
  title,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  pulse?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        TONE_BADGE_CLASS[tone],
        className,
      )}
    >
      <span className="relative flex h-1.5 w-1.5">
        {pulse ? (
          <span
            className={cn(
              'absolute inline-flex h-full w-full animate-ping rounded-full opacity-70',
              TONE_DOT_CLASS[tone],
            )}
          />
        ) : null}
        <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', TONE_DOT_CLASS[tone])} />
      </span>
      {children}
    </span>
  );
}
