import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Cloud, Loader2, QrCode, RefreshCw, Smartphone, Tv, X } from 'lucide-react';
import { signInWithGoogleForTvPairing, signInWithGoogleTokens } from '../firebase';

interface TvQrDisplayModalProps {
  onClose: () => void;
  onSuccess?: () => void;
}

/**
 * Shown on the Fire TV Stick / TV screen: generates an ephemeral 5-minute QR code
 * so the user scans it with their phone and links their Google account in 1 tap.
 */
export const TvQrDisplayModal: React.FC<TvQrDisplayModalProps> = ({ onClose, onSuccess }) => {
  const [code, setCode] = useState<string>('');
  const [pollToken, setPollToken] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'linking' | 'success' | 'expired' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linkedEmail, setLinkedEmail] = useState<string | null>(null);

  const createNewSession = useCallback(async () => {
    setStatus('loading');
    setErrorMsg(null);
    setQrDataUrl('');
    try {
      const res = await fetch('/api/tv-auth/session', { method: 'POST' });
      if (!res.ok) throw new Error('No se pudo crear el código QR.');
      const data = (await res.json()) as {
        code: string;
        pollToken: string;
        expiresAt: number;
      };
      const baseOrigin =
        typeof window !== 'undefined' && window.location.origin.startsWith('http')
          ? window.location.origin
          : 'https://ais-pre-3coe5ggx5anz2xueyjl6mt-468797739242.us-east5.run.app';
      const pairUrl = `${baseOrigin}/?tvLink=${encodeURIComponent(data.code)}`;
      const qrImg = await QRCode.toDataURL(pairUrl, {
        width: 280,
        margin: 2,
        color: { dark: '#090A0F', light: '#FFFFFF' },
        errorCorrectionLevel: 'M'
      });
      setCode(data.code);
      setPollToken(data.pollToken);
      setQrDataUrl(qrImg);
      setStatus('ready');
    } catch {
      setStatus('error');
      setErrorMsg('No se pudo generar el código QR. Verifica la conexión de tu TV.');
    }
  }, []);

  useEffect(() => {
    void createNewSession();
  }, [createNewSession]);

  useEffect(() => {
    if (status !== 'ready' || !code || !pollToken) return;
    let active = true;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/tv-auth/session/${encodeURIComponent(code)}?pollToken=${encodeURIComponent(pollToken)}`,
          { cache: 'no-store' }
        );
        if (!active) return;
        if (res.status === 404) {
          setStatus('expired');
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          status: string;
          idToken?: string | null;
          accessToken?: string | null;
          email?: string | null;
        };
        if (data.status === 'approved' && (data.idToken || data.accessToken)) {
          clearInterval(timer);
          setStatus('linking');
          try {
            const user = await signInWithGoogleTokens(
              data.idToken || null,
              data.accessToken || null
            );
            if (!active) return;
            setLinkedEmail(user.email || data.email || 'Tu cuenta de Google');
            setStatus('success');
            setTimeout(() => {
              onSuccess?.();
              onClose();
            }, 1500);
          } catch (authErr: unknown) {
            if (!active) return;
            const errCode =
              typeof authErr === 'object' && authErr !== null && 'code' in authErr
                ? String((authErr as { code?: string }).code || '')
                : '';
            setStatus('error');
            setErrorMsg(
              `No se pudo activar la sesión en el TV${errCode ? ` (${errCode})` : ''}. Genera un código nuevo e inténtalo otra vez.`
            );
          }
        }
      } catch {
        // Transient network hiccup; keep polling
      }
    }, 2500);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [status, code, pollToken, onClose, onSuccess]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vincular Fire Stick con Código QR"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#10131D] border border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl flex flex-col gap-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <QrCode className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                Vincular Fire Stick con Código QR
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Escanea con tu teléfono y conecta tu cuenta de Google sin escribir con el control.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana QR"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Left: High-Contrast Scannable QR Box */}
          <div className="md:col-span-5 flex flex-col items-center justify-center gap-3">
            <div className="w-[228px] h-[228px] rounded-2xl bg-white p-3 flex items-center justify-center shadow-xl">
              {status === 'loading' || status === 'linking' ? (
                <div className="flex flex-col items-center gap-2 text-slate-800">
                  <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
                  <span className="text-xs font-semibold">
                    {status === 'linking' ? 'Conectando cuenta...' : 'Generando QR...'}
                  </span>
                </div>
              ) : status === 'success' ? (
                <div className="flex flex-col items-center gap-2 text-emerald-700 text-center px-2">
                  <CheckCircle2 className="w-12 h-12 text-emerald-600" />
                  <span className="text-sm font-bold">¡Conectado!</span>
                  {linkedEmail && <span className="text-[11px] truncate max-w-full">{linkedEmail}</span>}
                </div>
              ) : qrDataUrl && status === 'ready' ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR para vincular ${code}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-slate-700 text-center px-3">
                  <QrCode className="w-10 h-10 text-slate-400" />
                  <span className="text-xs font-semibold">
                    {status === 'expired' ? 'Código expirado' : 'Error al generar QR'}
                  </span>
                </div>
              )}
            </div>

            {code && status === 'ready' && (
              <div className="text-center">
                <p className="text-[11px] text-slate-400">Código de confirmación</p>
                <p className="font-mono text-2xl font-extrabold tracking-[0.28em] text-amber-400 tabular-nums mt-0.5">
                  {code}
                </p>
              </div>
            )}
          </div>

          {/* Right: 3 Simple Living-Room Steps */}
          <div className="md:col-span-7 flex flex-col gap-4">
            <ol className="flex flex-col gap-3 text-sm text-slate-200">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Abre la cámara de tu <strong>teléfono Android</strong> y apunta al código QR en tu televisor.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  En tu teléfono, toca <strong>«Autorizar Fire Stick con Google»</strong> y elige tu cuenta.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  En 2 segundos tu Fire Stick cargará automáticamente tus listas, progreso y perfiles.
                </span>
              </li>
            </ol>

            {errorMsg && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => void createNewSession()}
                disabled={status === 'loading' || status === 'linking'}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${status === 'loading' ? 'animate-spin' : ''}`} />
                <span>Generar Nuevo QR</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TvQrPhoneApproveModalProps {
  code: string;
  onClose: () => void;
}

/**
 * Shown automatically on the user's phone when they scan the Fire TV QR code (`/?tvLink=CODE`).
 * Authenticates with Google in 1 tap and forwards the short-lived credential to the Fire TV.
 */
export const TvQrPhoneApproveModal: React.FC<TvQrPhoneApproveModalProps> = ({ code, onClose }) => {
  const [phase, setPhase] = useState<'ready' | 'authorizing' | 'done' | 'error'>('ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [approvedEmail, setApprovedEmail] = useState<string | null>(null);

  const handleApprove = async () => {
    setPhase('authorizing');
    setErrorMsg(null);
    try {
      const { user, idToken, accessToken } = await signInWithGoogleForTvPairing();
      if (!idToken && !accessToken) {
        throw new Error('No se obtuvo credencial de Google para compartir con el TV.');
      }
      const res = await fetch(`/api/tv-auth/session/${encodeURIComponent(code)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          accessToken,
          displayName: user.displayName || '',
          email: user.email || ''
        })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'El código QR expiró o ya fue usado.');
      }
      setApprovedEmail(user.email || user.displayName || 'Tu cuenta de Google');
      setPhase('done');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo completar la vinculación con el TV.';
      setErrorMsg(msg);
      setPhase('error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Autorizar Fire Stick TV"
      className="fixed inset-0 z-[125] bg-[#07080C]/95 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-[#11141E] border border-slate-700/80 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Tv className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Autorizar tu Fire Stick TV
              </h2>
              <p className="text-xs text-slate-400">
                Código detectado:{' '}
                <span className="font-mono font-bold text-amber-400 tracking-widest">{code}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-900 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {phase === 'done' ? (
          <div className="flex flex-col items-center text-center gap-3 py-4">
            <CheckCircle2 className="w-14 h-14 text-emerald-400" />
            <h3 className="font-display text-lg font-bold text-white">
              ¡Fire Stick vinculado!
            </h3>
            <p className="text-sm text-slate-300">
              Tu televisor ya recibió tu sesión de <strong>{approvedEmail}</strong> y sincronizará
              tus listas y progreso automáticamente.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              Listo, continuar en La App
            </button>
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 flex items-center gap-3 text-xs text-slate-300 leading-relaxed">
              <Smartphone className="w-5 h-5 text-amber-400 shrink-0" />
              <span>
                Confirma que ves el código <strong className="font-mono text-amber-300">{code}</strong> en tu televisor y toca el botón para iniciar sesión en tu Fire Stick con tu cuenta de Google.
              </span>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void handleApprove()}
                disabled={phase === 'authorizing'}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {phase === 'authorizing' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Cloud className="w-5 h-5" />
                )}
                <span>
                  {phase === 'authorizing'
                    ? 'Vinculando Fire Stick...'
                    : 'Autorizar Fire Stick con mi cuenta de Google'}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
