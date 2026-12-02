import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

export interface WebsiteToastMessage {
  id: string;
  text: string;
  type?: 'success' | 'info' | 'warning' | 'error';
  durationMs?: number;
}

const DEFAULT_DURATION_MS = 2500;
const DEDUPE_WINDOW_MS = 1200;

interface ToastContextType {
  toast: WebsiteToastMessage | null;
  showToast: (text: string, type?: WebsiteToastMessage['type'], durationMs?: number) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<WebsiteToastMessage | null>(null);
  // Mirrors `toast` synchronously: two showToast calls in the same tick decide
  // from the ref, so state updaters stay pure (React may invoke them twice).
  const currentToastRef = useRef<WebsiteToastMessage | null>(null);
  const queueRef = useRef<WebsiteToastMessage[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentToastsRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const processNext = useCallback(() => {
    clearTimer();
    if (queueRef.current.length === 0) {
      currentToastRef.current = null;
      setToast(null);
      return;
    }

    const nextToast = queueRef.current.shift()!;
    currentToastRef.current = nextToast;
    setToast(nextToast);

    const duration = nextToast.durationMs || DEFAULT_DURATION_MS;
    timerRef.current = setTimeout(() => {
      processNext();
    }, duration);
  }, [clearTimer]);

  const dismissToast = useCallback(() => {
    clearTimer();
    currentToastRef.current = null;
    setToast(null);
    setTimeout(() => {
      processNext();
    }, 0);
  }, [clearTimer, processNext]);

  const showToast = useCallback(
    (text: string, type: WebsiteToastMessage['type'] = 'success', durationMs?: number) => {
      if (!text || !text.trim()) return;

      const cleanText = text.trim();
      const dedupeKey = `${type}:${cleanText}`;
      const now = Date.now();

      // Deduplication check
      const lastTime = recentToastsRef.current.get(dedupeKey);
      if (lastTime && now - lastTime < DEDUPE_WINDOW_MS) {
        return;
      }

      if (currentToastRef.current?.text === cleanText) {
        return;
      }
      if (queueRef.current.some((t) => t.text === cleanText)) {
        return;
      }

      recentToastsRef.current.set(dedupeKey, now);

      const newToast: WebsiteToastMessage = {
        id: `wtoast_${now}_${Math.random().toString(36).substring(2, 6)}`,
        text: cleanText,
        type,
        durationMs,
      };

      if (!currentToastRef.current) {
        clearTimer();
        const duration = newToast.durationMs || DEFAULT_DURATION_MS;
        timerRef.current = setTimeout(() => {
          processNext();
        }, duration);
        currentToastRef.current = newToast;
        setToast(newToast);
      } else {
        queueRef.current.push(newToast);
      }
    },
    [clearTimer, processNext],
  );

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  return <ToastContext.Provider value={{ toast, showToast, dismissToast }}>{children}</ToastContext.Provider>;
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
