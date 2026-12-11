import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected workspace error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('LeadForce ErrorBoundary caught error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0D0F12] flex items-center justify-center p-6 text-[#F1F4F9]">
          <div className="w-full max-w-lg bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6">
            <p className="font-mono-num text-[11px] uppercase tracking-[0.12em] text-red-400 mb-2">
              Workspace Recovery
            </p>
            <h1 className="font-display text-xl font-bold text-[#F1F4F9] mb-2">
              Unable to complete workspace operation
            </h1>
            <p className="text-sm text-[#7E8B9B] mb-4 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] transition-colors cursor-pointer"
            >
              Reload LeadForce CRM
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
