/**
 * Calls onResize when el changes size, on the next frame. A ResizeObserver whose callback changes
 * the layout in the same frame makes the browser report "ResizeObserver loop completed with
 * undelivered notifications"; waiting one frame never does. Returns the function that stops it.
 */
export function observeSize(el: Element, onResize: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }
  let frame = 0;
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(onResize);
  });
  ro.observe(el);
  return () => {
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}
