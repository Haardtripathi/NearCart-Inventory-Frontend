import { useState } from 'react'

import { cn } from '@/lib/utils'

/** A pack photo on white, or the first letter of the name when there is none. */
export function CatalogPhoto({ src, name, className }: { src?: string | null; name: string; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
        className={cn('rounded-md bg-white object-contain', className)}
      />
    )
  }

  return (
    <span aria-hidden className={cn('flex items-center justify-center rounded-md bg-accent text-2xl font-bold text-accent-foreground', className)}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
