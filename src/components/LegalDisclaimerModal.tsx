import React from 'react';
import { ArrowLeft, CheckCircle2, Scale, ShieldAlert, X } from 'lucide-react';

interface LegalDisclaimerModalProps {
  activeDomain: string;
  onClose: () => void;
}

export const LegalDisclaimerModal: React.FC<LegalDisclaimerModalProps> = ({
  activeDomain,
  onClose
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-[#07080D]/95 backdrop-blur-md overflow-y-auto flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-[#11141E] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Sticky Header */}
        <div className="px-5 py-4 bg-[#0B0D14] border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Scale className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              Aviso Legal y Descargo de Responsabilidad
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar aviso legal"
            className="w-9 h-9 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Legal Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex flex-col gap-5 text-xs sm:text-sm text-slate-300 leading-relaxed">
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-amber-200">
                Naturaleza de esta aplicación web (Uso estrictamente personal y sin fines de lucro)
              </p>
              <p className="text-xs text-amber-100/85">
                <strong>CineStream Vault (La App)</strong> es un organizador personal de catálogo cinematográfico, listas privadas, marcadores y visor web. No es un servicio comercial, no cobra suscripciones ni genera ingresos publicitarios.
              </p>
            </div>
          </div>

          <section className="flex flex-col gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              1. No alojamiento ni distribución de contenido multimedia
            </h3>
            <p>
              Esta aplicación <strong>no aloja, almacena, copia, sube ni retransmite</strong> ningún archivo de video, película, serie ni transmisión deportiva en sus propios servidores. Toda la información de sinopsis, pósters, galería de escenas y valoraciones proviene de fuentes públicas de metadatos cinematográficos (como IMDb, Cinemeta y TVMaze), mientras que cualquier reproducción se carga directamente desde sitios web de terceros independientes elegidos por el usuario (actualmente configurado en <span className="font-mono text-amber-300">{activeDomain}</span>).
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              2. Responsabilidad exclusiva del usuario
            </h3>
            <p>
              El usuario que accede a <strong>La App</strong> o añade enlaces propios (en el buscador IMDb, el gestor de dominios o la sección de deportes) asume la <strong>responsabilidad exclusiva</strong> del uso que realice de dichos sitios externos y se compromete a respetar las leyes de propiedad intelectual y derechos de autor aplicables en su país o jurisdicción. El creador de esta interfaz queda exonerado de cualquier uso indebido por parte de terceros.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              3. Propiedad intelectual y derechos de autor (DMCA)
            </h3>
            <p>
              Todas las marcas comerciales, títulos, carteles, imágenes promocionales y logotipos de plataformas pertenecen a sus respectivos propietarios legales y se muestran únicamente con fines informativos, de catalogación personal y de referencia. Ante cualquier reclamación sobre contenido alojado en servidores externos, las solicitudes deben dirigirse directamente a los proveedores de origen responsables de dicho alojamiento.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              4. Privacidad y datos locales
            </h3>
            <p>
              Tus listas personalizadas, progreso de reproducción y enlaces personales guardados se almacenan únicamente para tu uso personal en tu dispositivo/sesión y no se comparten ni venden a terceros.
            </p>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 bg-[#0B0D14] border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>Volver Atrás</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Entendido y Aceptar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
