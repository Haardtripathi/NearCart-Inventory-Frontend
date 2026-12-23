import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Floats above the page (and above the phone's bottom menu). Pages using it leave room below.
 *  In a portal, because the fade-in animation of a page would otherwise pin it to the page's end. */
export function FloatingBar({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-x-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-xl rounded-md border border-slate-200 bg-white p-3 shadow-[0_18px_38px_rgba(15,23,42,0.2)] lg:bottom-6 lg:left-auto lg:right-8 lg:mx-0 lg:w-[30rem]">
      {children}
    </div>,
    document.body,
  )
}
