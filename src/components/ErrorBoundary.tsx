import React, { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في واجهة النظام.',
    };
  }

  public componentDidCatch(error: Error) {
    console.error('SAGB UI ErrorBoundary:', error);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full sagb-panel rounded-xl p-8 text-center">
            <div className="w-12 h-12 mx-auto mb-4 rounded-lg bg-[#630404]/15 border border-[#630404]/30 flex items-center justify-center text-[#8A0B0B]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold mb-2">تعذّر عرض هذه الصفحة</h2>
            <p className="text-sm text-[#A1A1AA] mb-6 leading-relaxed">
              واجهت البوابة خطأً تقنياً مؤقتاً. يمكنك إعادة المحاولة أو تحديث الصفحة.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#630404] hover:bg-[#8A0B0B] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
