import * as React from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm placeholder:text-muted focus:border-brand focus:outline-2 focus:outline-brand/30',
        className,
      )}
      {...props}
    />
  )
}
