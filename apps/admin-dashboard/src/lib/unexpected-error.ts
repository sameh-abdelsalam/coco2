/**
 * Whether an uncaught error is the dashboard's own failure, worth telling the user about. Browser
 * notes and other people's code are not: a ResizeObserver loop note (harmless by the spec), a
 * cross-origin "Script error." or a file from another origin (browser extensions), and a request
 * that was cancelled on purpose (AbortError).
 */
export function isAppFailure(e: { message?: string; filename?: string; reason?: unknown }, origin = window.location.origin): boolean {
  const reason = e.reason as { name?: string } | undefined;
  if (reason?.name === 'AbortError') return false;
  const message = e.message ?? '';
  if (message.includes('ResizeObserver loop')) return false;
  if (message === 'Script error.' && !e.filename) return false;
  if (e.filename && !e.filename.startsWith(origin)) return false;
  return true;
}
