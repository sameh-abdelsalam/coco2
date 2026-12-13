import { useState } from 'react';

/** The dashboard's look, dark (default) or light, kept on this browser (owner, 2026-12-13). */
const KEY = 'coco-color-mode';

export const applyColorMode = () => document.documentElement.classList.toggle('light', localStorage.getItem(KEY) === 'light');

export function useColorMode() {
  const [light, setLight] = useState(() => document.documentElement.classList.contains('light'));
  const toggle = () => {
    const next = !light;
    localStorage.setItem(KEY, next ? 'light' : 'dark');
    document.documentElement.classList.toggle('light', next);
    setLight(next);
  };
  return { light, toggle };
}
