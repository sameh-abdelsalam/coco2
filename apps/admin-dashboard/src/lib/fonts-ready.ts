/**
 * Waits for the font weights the first screen uses before the app draws (owner, 2026-12-03: no
 * jumps). The font's stylesheet swaps the font in when it arrives, so drawing earlier shows the
 * text in a fallback font first and every line moves when Thmanyah Sans replaces it. A slow or
 * failed download never blocks the app for long: it draws after `maxWait` anyway.
 */
export function fontsReady(weights = [300, 400, 500, 700, 900], maxWait = 2500): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  const loads = Promise.all(
    weights.map((w) => document.fonts.load(`${w} 16px ${getComputedStyle(document.documentElement).getPropertyValue('--app-font').trim() || '"Thmanyah Sans"'}`, 'كوكو 0123')),
  ).then(
    () => undefined,
    () => undefined,
  );
  return Promise.race([loads, new Promise<void>((resolve) => window.setTimeout(resolve, maxWait))]);
}
