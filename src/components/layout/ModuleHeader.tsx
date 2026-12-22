import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function ModuleHeader({
  code,
  eyebrow,
  title,
  description,
  info,
  children,
  className,
}: {
  code?: string;
  eyebrow?: string;
  title: string;
  description: string;
  /** Progressive disclosure: detailed specs live behind the info icon. */
  info?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {(code || eyebrow) ? (
          <div className="flex items-center gap-2">
            {code ? (
              <span className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-primary">
                {code}
              </span>
            ) : null}
            {eyebrow ? <span className="micro-label">{eyebrow}</span> : null}
          </div>
        ) : null}
        <div className="mt-1.5 flex items-center gap-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          {info ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`Info ${title}`}
                  className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-[11px] leading-relaxed">
                {info}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{description}</p>
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}
