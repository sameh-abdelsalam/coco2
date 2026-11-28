import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const HOST_ID = 'bottom-bars';

/**
 * Where the floating bars live (form save bar, table bulk-action bar): the last child of the
 * content area in `App.tsx`. It sticks to the bottom of the screen and, on a short page, the
 * content area still fills the screen, so the bars are always at the very bottom of the open page
 * (owner, 2026-11-29). It is outside the page wrapper (whose entrance animation would move them),
 * inside the content area (never over the sidebar). Bars stack upwards in the order they mount.
 */
export const BottomBarsHost: React.FC = () => (
  <div className="sticky bottom-0 z-30 h-0 pointer-events-none">
    <div id={HOST_ID} className="absolute bottom-3 inset-x-1.5 sm:inset-x-2 flex flex-col gap-2" />
  </div>
);

/**
 * Renders a bar into `BottomBarsHost`, and leaves `spacer` in the page where it is placed:
 * an empty block as tall as the bar, so at the end of the page the last content stays above it.
 */
export const BottomBar: React.FC<{ spacer: string; children: React.ReactNode }> = ({ spacer, children }) => {
  const [host, setHost] = useState<HTMLElement | null>(null);
  // The host is drawn after the page in the same commit, so it is looked up once mounted.
  useEffect(() => setHost(document.getElementById(HOST_ID)), []);
  return (
    <>
      <div aria-hidden="true" className={spacer} />
      {host && createPortal(children, host)}
    </>
  );
};

/**
 * Renders the form's save and cancel buttons at the very bottom-left of the screen, on every page
 * (owner, 2026-11-29), and leaves `spacer` in the page so the last content stays above them. When a
 * table bar is shown too, they sit above it (`.form-actions-corner` in `index.css`).
 */
export const CornerActions: React.FC<{ spacer: string; children: React.ReactNode }> = ({ spacer, children }) => (
  <>
    <div aria-hidden="true" className={spacer} />
    {createPortal(<div className="form-actions-corner fixed bottom-3 left-3 z-40 pointer-events-none">{children}</div>, document.body)}
  </>
);
