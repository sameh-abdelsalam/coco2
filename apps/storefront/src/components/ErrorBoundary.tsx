import React, { ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    (this as any).state = {
      hasError: false,
      error: null,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled React Error Boundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    const state = (this as any).state as State;
    const props = (this as any).props as Props;
    if (state.hasError) {
      return (
        <div dir="rtl" className="w-full min-h-screen bg-[#0a0a0c] text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-[#171719] border border-white/10 rounded-3xl p-8 shadow-2xl flex flex-col items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>
            
            <h2 className="text-2xl font-bold text-white">حدث خطأ مؤقت في الواجهة</h2>
            <p className="text-xs text-neutral-400 leading-relaxed">
              نعتذر عن هذا الخلل المباغت. تم تسجيل المشكلة ويمكنك إعادة تحميل الصفحة لمواصلة التصفح بسلاسة
            </p>

            <button
              type="button"
              onClick={this.handleReload}
              className="mt-4 px-6 py-3 rounded-full bg-[#d8f946] text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#c2e438] transition-colors cursor-pointer w-full"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة تحميل الصفحة</span>
            </button>
          </div>
        </div>
      );
    }

    return props.children;
  }
}
