import * as React from "react"
import { createPortal } from "react-dom"

let lockCount = 0

/** Locks page scrolling while at least one floating window is open. */
function useScrollLock() {
  React.useEffect(() => {
    lockCount += 1
    const html = document.documentElement
    if (lockCount === 1) {
      html.style.overflow = "hidden"
      document.body.style.overflow = "hidden"
    }
    return () => {
      lockCount -= 1
      if (lockCount === 0) {
        html.style.overflow = ""
        document.body.style.overflow = ""
      }
    }
  }, [])
}

/**
 * Shared wrapper for every floating window (modal, dialog, confirm).
 * Renders into document.body so it is centered on the whole viewport and its
 * blur covers the entire screen (page-transition transforms can't trap it),
 * and blocks scrolling of the page behind it while open.
 *
 * Mount it only while the window is shown.
 */
export function ModalOverlay({ children }: { children: React.ReactNode }) {
  useScrollLock()
  return createPortal(children, document.body)
}
