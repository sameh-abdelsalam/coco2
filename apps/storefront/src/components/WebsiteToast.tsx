import React from 'react';
import { useToast } from '../context/ToastContext';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export const WebsiteToast: React.FC = () => {
  const { toast, dismissToast } = useToast();

  if (!toast) return null;

  const getIcon = () => {
    switch (toast.type) {
      case 'error':
        return <AlertCircle size={20} style={{ color: '#ef4444', flexShrink: 0 }} />;
      case 'warning':
        return <AlertTriangle size={20} style={{ color: '#f59e0b', flexShrink: 0 }} />;
      case 'info':
        return <Info size={20} style={{ color: '#3b82f6', flexShrink: 0 }} />;
      default:
        return <CheckCircle2 size={20} style={{ color: '#d8f946', flexShrink: 0 }} />;
    }
  };

  return (
    <div
      aria-live="polite"
      role="status"
      style={{
        position: 'fixed',
        bottom: '28px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 999999,
        pointerEvents: 'none',
        display: 'flex',
        justifyContent: 'center',
        width: 'auto',
        maxWidth: '92vw',
      }}
    >
      <div
        style={{
          pointerEvents: 'auto',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.65rem 1.25rem',
          background: '#090d16',
          color: '#ffffff',
          border: '1.5px solid #d8f946',
          borderRadius: '9999px',
          boxShadow: '0 12px 35px rgba(0, 0, 0, 0.85)',
          fontSize: '0.88rem',
          fontWeight: 800,
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          animation: 'websiteToastIn 0.22s ease-out forwards',
          userSelect: 'none',
        }}
      >
        {getIcon()}
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#ffffff' }}>
          {toast.text}
        </span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="إغلاق"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '2px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: '0.2rem',
            flexShrink: 0,
          }}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
};
