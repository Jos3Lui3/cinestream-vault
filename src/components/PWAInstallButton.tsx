import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isFirefox, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={install}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          <span>Instalar La App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-amber-400" />
          <span>{isFirefox ? 'Instalar en Firefox' : isIOS ? 'Instalar en iOS' : 'Instalar App'}</span>
        </button>
      )}

      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#11141E] border border-slate-800 rounded-2xl max-w-md w-full p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-100">
                Instalar La App en tu Dispositivo
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs text-slate-300 leading-relaxed">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/90">
                <p className="font-semibold text-amber-400 mb-1">
                  En Firefox para Android (Recomendado con tu Anti-Ad):
                </p>
                <p>
                  1. Abre el enlace directo de <strong>La App</strong> en tu navegador <strong>Firefox</strong>.<br />
                  2. Toca el menú de los tres puntos (⋮) y selecciona <strong>«Instalar»</strong> o <strong>«Añadir a la pantalla de inicio»</strong>.<br />
                  3. La App se abrirá a pantalla completa como aplicación nativa pero usando el bloqueador de anuncios de tu Firefox.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/90">
                <p className="font-semibold text-slate-100 mb-1">
                  En Amazon Fire TV Stick:
                </p>
                <p>
                  Abre la URL de La App en Firefox para Fire TV, TV Bro o Amazon Silk y guárdala en tus Marcadores Rápidos o Pantalla de Inicio, luego activa el <strong>Modo Fire Stick TV</strong> en la barra superior.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
