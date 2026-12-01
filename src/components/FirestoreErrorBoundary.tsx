import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FIREBASE_CONSOLE_UPGRADE_URL } from '../firebase';

interface FirestoreErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  FirestoreErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false
    };
  }

  static getDerivedStateFromError(error: Error): FirestoreErrorBoundaryState {
    const rawMsg = error?.message || 'Error inesperado en la sincronización en la nube.';
    const isQuotaError = /quota exceeded/i.test(rawMsg);
    let friendly = rawMsg;

    try {
      const parsed = JSON.parse(rawMsg) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        if (/quota exceeded/i.test(parsed.error)) {
          friendly =
            'Se alcanzó el límite diario gratuito de lecturas/escrituras de Firestore. El límite se restablece mañana.';
        } else if (/permission|insufficient/i.test(parsed.error)) {
          friendly =
            'Tu sesión de sincronización en la nube no tiene permiso para esa operación. Intenta volver a iniciar sesión con Google.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      // Keep original message
    }

    return {
      hasError: true,
      errorMessage: friendly,
      isQuotaError
    };
  }

  componentDidCatch(error: Error): void {
    console.error('La App ErrorBoundary:', error);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#07080D] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#11141E] border border-amber-500/40 rounded-2xl p-6 flex flex-col items-center text-center gap-4 shadow-2xl">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-white">
            Problema de sincronización en La App
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {this.state.errorMessage}
          </p>
          {this.state.isQuotaError && (
            <a
              href={FIREBASE_CONSOLE_UPGRADE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-amber-400 hover:underline font-semibold"
            >
              Ver detalles de cuota en Firebase Console
            </a>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Recargar La App</span>
          </button>
        </div>
      </div>
    );
  }
}
