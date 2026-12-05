import React, { useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Plus,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { AdShieldMode, DomainMirror } from '../../server';

interface DomainManagerViewProps {
  mirrors: DomainMirror[];
  activeDomain: string;
  autoUpdateEnabled: boolean;
  lastGlobalProbeAt: string;
  adShieldLevel: AdShieldMode;
  onSelectDomain: (domain: string) => Promise<void>;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
  onProbeAllDomains: () => Promise<void>;
  onAddCustomDomain: (domain: string, notes: string, setAsActive: boolean) => Promise<void>;
  onChangeAdShield: (level: AdShieldMode) => void;
}

export const DomainManagerView: React.FC<DomainManagerViewProps> = ({
  mirrors,
  activeDomain,
  autoUpdateEnabled,
  lastGlobalProbeAt,
  adShieldLevel,
  onSelectDomain,
  onToggleAutoUpdate,
  onProbeAllDomains,
  onAddCustomDomain,
  onChangeAdShield
}) => {
  const [isProbing, setIsProbing] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [newDomainNotes, setNewDomainNotes] = useState('');
  const [setNewAsActive, setSetNewAsActive] = useState(true);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const handleRunProbe = async () => {
    setIsProbing(true);
    setStatusFeedback(null);
    await onProbeAllDomains();
    setIsProbing(false);
    setStatusFeedback(
      'Directorio oficial (vidsrc-domains.me) sincronizado y espejos verificados. Todos tus dispositivos usan ahora los dominios Live activos.'
    );
  };

  const handleAddDomainSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainInput.trim()) return;
    setIsProbing(true);
    await onAddCustomDomain(newDomainInput, newDomainNotes, setNewAsActive);
    setNewDomainInput('');
    setNewDomainNotes('');
    setIsProbing(false);
    setStatusFeedback('Nuevo dominio de El Sitio añadido y propagado a tu Fire Stick y Android.');
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2.5 text-amber-400 text-xs font-mono tabular-nums mb-2">
            <Globe className="w-4 h-4" />
            <span>SINCRONIZACIÓN OFICIAL EN VIVO · VIDSRC-DOMAINS.ME</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-100">
            Gestor Automático de Dominios Oficiales de El Sitio
          </h2>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            <strong>La App</strong> consulta automáticamente el directorio oficial{' '}
            <span className="font-mono text-slate-200">vidsrc-domains.me</span> para mantener siempre los espejos{' '}
            <strong>Live</strong> actualizados, retirar dominios caídos (<em>Dead / Use New</em>) y conservar respaldos independientes en tu Fire Stick, celular Android y web sin reinstalar nada.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onToggleAutoUpdate(!autoUpdateEnabled)}
            className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
              autoUpdateEnabled
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Auto-Rotación: {autoUpdateEnabled ? 'Activada' : 'Manual'}</span>
          </button>

          <button
            type="button"
            onClick={handleRunProbe}
            disabled={isProbing}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isProbing ? 'animate-spin' : ''}`} />
            <span>{isProbing ? 'Verificando Espejos...' : 'Sondear Dominios Ahora'}</span>
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-200 flex items-center justify-between">
          <span>{statusFeedback}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-emerald-400 hover:underline ml-4 whitespace-nowrap"
          >
            Entendido
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 bg-[#11141E] border border-slate-800/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Red de Dominios Espejo Configurados en La App
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Dominio activo: {activeDomain} · Último sondeo:{' '}
              {new Date(lastGlobalProbeAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
          </div>

          <div className="divide-y divide-slate-800/70">
            {mirrors.map(mirror => {
              const isCurrent = mirror.domain === activeDomain;
              return (
                <div
                  key={mirror.domain}
                  className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    isCurrent ? 'bg-amber-500/5' : 'hover:bg-slate-900/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-base font-bold text-slate-100">
                        https://{mirror.domain}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        · {mirror.status === 'online' ? 'Operativo' : 'Respaldo'}
                        {mirror.latencyMs !== null ? ` · ${mirror.latencyMs} ms` : ''}
                      </span>
                      {isCurrent && (
                        <span className="text-xs font-semibold text-amber-400">
                          · Activo en todos tus dispositivos
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{mirror.notes}</p>
                    <p className="text-[11px] font-mono text-slate-500 mt-1 truncate">
                      Plantilla IMDb: {mirror.urlTemplateMovie}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectDomain(mirror.domain)}
                      disabled={isCurrent}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isCurrent
                          ? 'bg-amber-500 text-slate-950 cursor-default'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800'
                      }`}
                    >
                      {isCurrent ? 'Dominio Principal' : 'Usar este Dominio'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-6">
          <form
            onSubmit={handleAddDomainSubmit}
            className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                Registrar Nuevo Dominio de El Sitio
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Si descubres un nuevo dominio de VidSrc en el futuro, añádelo aquí una sola vez y se actualizará al instante en tu Fire Stick y en Firefox Android.
            </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-domain-host" className="text-xs font-medium text-slate-300">
                Host o URL del Dominio
              </label>
              <input
                id="new-domain-host"
                type="text"
                value={newDomainInput}
                onChange={e => setNewDomainInput(e.target.value)}
                placeholder="Ej. vidsrc.pro o www.vidsrc.sh"
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100 font-mono placeholder:text-slate-500"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-domain-notes" className="text-xs font-medium text-slate-300">
                Etiqueta o Nota (opcional)
              </label>
              <input
                id="new-domain-notes"
                type="text"
                value={newDomainNotes}
                onChange={e => setNewDomainNotes(e.target.value)}
                placeholder="Ej. Nuevo dominio espejo oficial"
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={setNewAsActive}
                onChange={e => setSetNewAsActive(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span>Activar inmediatamente como dominio predeterminado</span>
            </label>

            <button
              type="submit"
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Guardar y Sincronizar Dominio</span>
            </button>
          </form>

          <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                Modo de Reproducción y Anti-Anuncios
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Optimizado para tu flujo en <strong>Firefox con bloqueador de anuncios</strong> para que <strong>El Sitio</strong> nunca muestre el bloqueo de <code>sandboxed frame</code>.
            </p>

            <div className="flex flex-col gap-2">
              {(
                [
                  {
                    id: 'firefox_native',
                    label: 'Modo Nativo Firefox (Sin Sandbox · Recomendado)',
                    desc: 'Carga el reproductor de El Sitio sin etiqueta sandbox para que nunca se bloquee, dejando que el Anti-Ad de tu Firefox elimine los anuncios.'
                  },
                  {
                    id: 'proxy',
                    label: 'Modo Proxy Anti-Anuncios (Para Fire Stick TV)',
                    desc: 'El servidor de La App limpia las listas de anuncios (popads, adsterra, window.open) y neutraliza el detector de sandbox de El Sitio.'
                  },
                  {
                    id: 'strict',
                    label: 'Modo Sandbox HTML5',
                    desc: 'Usa el atributo sandbox del navegador (solo para espejos secundarios que no bloqueen iframes con sandbox).'
                  }
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAdShield(opt.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col gap-1 ${
                    adShieldLevel === opt.id
                      ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                      : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{opt.label}</span>
                    {adShieldLevel === opt.id && (
                      <span className="text-amber-400 font-mono">Activo</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-normal">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
