import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Une erreur inattendue est survenue.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Synchronisation Cloud interrompue (${parsed.operationType || 'accès'}) : ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('StadeTV Pro ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F3F2EE] dark:bg-[#08090B] text-[#121316] dark:text-[#F3F2EE]">
          <div className="max-w-md w-full border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#D9381E]">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-2xl font-semibold uppercase tracking-wide">
                Interruption du lecteur
              </h1>
            </div>
            <p className="text-sm text-[#5C5F66] dark:text-[#9699A0] leading-relaxed">
              {this.state.message}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reprendre
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-semibold"
              >
                Recharger l’application
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
