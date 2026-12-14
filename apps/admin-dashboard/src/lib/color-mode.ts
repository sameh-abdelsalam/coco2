import { useLayoutEffect, useState } from 'react';

/** The dashboard's look, dark (default) or light, kept on this browser (owner, 2026-12-13). */
const KEY = 'coco-color-mode';

// Storage can be blocked (some private modes): the look then stays dark and is not remembered.
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const applyColorMode = () => document.documentElement.classList.toggle('light', read() === 'light');

export function useColorMode() {
  const [light, setLight] = useState(() => document.documentElement.classList.contains('light'));
  const toggle = () => {
    const next = !light;
    try {
      localStorage.setItem(KEY, next ? 'light' : 'dark');
    } catch {
      // not remembered
    }
    document.documentElement.classList.toggle('light', next);
    setLight(next);
  };
  return { light, toggle };
}

/** The light look while the calling screen is shown, whatever this browser saved (the closed-store page). */
export function useForcedLight() {
  useLayoutEffect(() => {
    document.documentElement.classList.add('light');
    return () => void applyColorMode();
  }, []);
}
