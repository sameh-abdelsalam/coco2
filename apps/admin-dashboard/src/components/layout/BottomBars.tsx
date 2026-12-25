import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { observeSize } from '@/lib/observe-size';

const HOST_ID = 'bottom-bars';

/**
 * Where the floating bars live (form save bar, table bulk-action bar): the last child of the
 * content area in `App.tsx`. It sticks to the bottom of the screen and, on a short page, the
 * content area still fills the screen, so the bars are always at the very bottom of the open page
 * (owner, 2026-11-29). It is outside the page wrapper (whose entrance animation would move them),
 * inside the content area (never over the sidebar). Bars share one place, so one that is not shown never lifts another off the bottom.
 */
export const BottomBarsHost: React.FC = () => (
  <div className="sticky bottom-0 z-30 h-0 pointer-events-none">
    <div id={HOST_ID} className="absolute bottom-3 inset-x-1.5 sm:inset-x-2 grid grid-cols-1 items-end [&>*]:[grid-area:1/1] [&>*]:min-w-0" />
  </div>
);

/**
 * Renders a bar into `BottomBarsHost`, and leaves `spacer` in the page where it is placed:
 * an empty block as tall as the bar, so at the end of the page the last content stays above it.
 */
export const BottomBar: React.FC<{ spacer: string; children: React.ReactNode }> = ({ spacer, children }) => {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  // The host is drawn after the page in the same commit; if it mounts later (or is remounted),
  // the bar follows it instead of disappearing for the rest of the page.
  useEffect(() => {
    const find = () => setHost(document.getElementById(HOST_ID));
    find();
    const observer = new MutationObserver(find);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  // On a narrow screen the bar wraps to more lines; the spacer follows its real height so the last
  // content (the pagination) is never under it (third live review, G-7).
  useEffect(() => {
    if (!bar) return;
    return observeSize(bar, () => setHeight(bar.offsetHeight));
  }, [bar]);
  return (
    <>
      <div aria-hidden="true" className={spacer} style={height ? { height } : undefined} />
      {host && createPortal(<div ref={setBar}>{children}</div>, host)}
    </>
  );
};
