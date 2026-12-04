export interface ChangelogEntry {
  version: string;
  versionCode: number;
  channel?: 'apk' | 'web';
  date: string;
  title: string;
  isCurrent?: boolean;
  highlights: string[];
}

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.0.15',
    versionCode: 16,
    channel: 'apk',
    date: 'Dic 2026',
    title: 'Reproductor Fire TV ultrarrápido y estable (corrección de pausas de carga)',
    isCurrent: true,
    highlights: [
      'Eliminado el cuello de botella de escritura en disco (SimpleCache) y el transporte OkHttp HTTP/2 que ralentizaban la carga de los segmentos HLS en Fire TV Stick.',
      'Restaurado el motor directo nativo de Android (DefaultHttpDataSource) con arranque aún más rápido (1.0 segundo de búfer inicial y recuperación en 2.0 segundos).',
      'Búfer en RAM optimizado (15s–30s sin búfer trasero pesado) para evitar saturación de memoria y mantener la reproducción fluida y estable en todo momento.',
      'Limpieza automática en segundo plano de la caché en disco anterior y reintento rápido solo ante cortes reales de Wi-Fi durante la reproducción.',
    ],
  },
  {
    version: '1.0.14',
    versionCode: 15,
    channel: 'apk',
    date: 'Dic 2026',
    title: 'Saltar Intro, Créditos con Similares/Saga, Auto-Actualizador interno, ClearLogos y Motor Fire TV Ultra-Fluido',
    highlights: [
      'Actualizador automático integrado desde GitHub Releases: a partir de esta versión La App detecta nuevas actualizaciones al iniciar, descarga la APK con barra de progreso y lanza la instalación directa en Fire TV y Android sin volver a usar Downloader.',
      'Botón flotante «⏭ Saltar Intro (OK)» y detección exacta de créditos finales (TheIntroDB para películas/series y AniSkip para anime), tanto en el reproductor nativo de Fire TV como en Android y Web.',
      'Carrusel inteligente «A continuación / Películas similares» en los créditos finales de cada película: prioriza automáticamente la siguiente entrega de la misma Saga y muestra títulos similares reales de IMDb navegables con el control remoto.',
      'Motor nativo Fire TV ExoPlayer de nueva generación: transporte HTTP/2 con OkHttp, caché local inteligente de 80 MB en disco (SimpleCache), arranque rápido de 1.5s, búfer trasero en RAM de 15s para retrocesos instantáneos (-10s) y reintento silencioso automático ante microcortes de Wi-Fi.',
      'Logotipos oficiales transparentes (ClearLogos) en el banner principal de Inicio y dentro de cada ficha, con respaldo automático a tipografía cinematográfica.',
      'Fluidez y gestión de memoria: modo GPU-Lite para Fire TV (sin filtros pesados), listas largas virtualizadas con TanStack Virtual, caché persistente en IndexedDB y limpieza automática de memoria Android al cambiar de pestañas.',
    ],
  },
  {
    version: '1.0.13',
    versionCode: 14,
    channel: 'apk',
    date: 'Dic 2026',
    title: 'Menú lateral de Ajustes en Fire TV (Formato, Audio+, Calidad, Velocidad, Modo Noche, Subtítulos) y Siguiente Episodio automático',
    highlights: [
      'Nuevo panel lateral «⚙ Ajustes» en el reproductor nativo de Fire TV (100% manejable con las flechas y OK del control remoto, con memoria automática de tus preferencias).',
      'Formato de imagen en vivo: cambia al instante entre «Ajustar (Original)», «Rellenar (Zoom sin deformar)» para eliminar franjas negras en películas panorámicas y «Estirar (Pantalla completa)».',
      'Audio+ (Potenciador de volumen por hardware): amplifica diálogos bajos en +4 dB, +8 dB o +12 dB directamente desde el motor de audio de Android.',
      'Calidad de video real del flujo (Auto Máx HD, Auto Fluido o resolución específica 1080p/720p/480p) y selector de Velocidad de reproducción (0.5x a 2x).',
      'Modo Noche (Brillo): atenúa la imagen en 3 niveles (-20%, -40%, -60%) manteniendo los subtítulos y menús perfectamente nítidos para ver de noche sin deslumbrar.',
      'Control avanzado de subtítulos en vivo: encendido/apagado, 3 tamaños de letra (Normal, Grande, Gigante TV) y ajuste de sincronización/desfase (-5.0s a +5.0s en pasos de 0.5s).',
      'Tarjeta flotante «Siguiente episodio en 10s» para Series y Anime: al terminar un capítulo aparece una cuenta regresiva automática con «Reproducir ahora» o «Cancelar» con el botón Atrás.',
    ],
  },
  {
    version: '1.0.12.1',
    versionCode: 13,
    channel: 'web',
    date: 'Dic 2026',
    title: 'Historial sincronizado en la nube, Similares optimizados para Fire TV y registro Web/APK',
    highlights: [
      'Historial permanente sincronizado en la nube con Firebase: todo título que abras o reproduzcas se guarda automáticamente entre tu Fire Stick, celular Android y navegador web, incluyendo borrado individual o vaciado completo en tiempo real.',
      'Sección «Títulos Similares y Recomendados» reposicionada justo arriba de las reseñas dentro de cada ficha y optimizada para el control remoto de Fire TV (navegación fluida con foco dorado completo).',
      'Foco visual corregido en Mi Lista e Historial: el marco dorado ahora rodea la tarjeta completa (póster + título) en lugar de solo la franja inferior.',
      'Nuevo registro de cambios profesional con distintivo entre «Actualización Web (sin recompilar APK)» y «APK Nativa» para llevar control exacto de cada mejora.',
    ],
  },
  {
    version: '1.0.12',
    versionCode: 13,
    channel: 'apk',
    date: 'Dic 2026',
    title: 'Calidad HD inmediata, barra interactiva y episodios en Fire TV + Historial, Sagas y Anime',
    highlights: [
      'Reproductor nativo Fire TV mejorado: ahora inicia directamente en la máxima calidad HD disponible (con selector HD Máx / Auto / 720p), permite moverse libremente por cualquier punto de la barra de tiempo con el control remoto (Arriba → Izquierda/Derecha → OK) e incorpora selector completo de Temporadas, Episodios y botón Siguiente Episodio para series.',
      'Nueva lista permanente «Historial» dentro de Mi Lista: guarda todo lo que abras o reproduzcas aunque lo borres de Continuar Viendo o de tus listas, con opción de vaciar todo o seleccionar títulos específicos para eliminar en el orden que quieras.',
      'Navegación fluida en Mi Lista: el cursor ya baja y sube sin atascarse entre filas, con tarjetas limpias (centro abre la ficha, abajo solo botón de Play con porcentaje y botón Eliminar).',
      'Sagas corregidas: todas inician contraídas de verdad y al bajar desde Ranking IMDb el cursor cae directamente en «Desplegar todas».',
      'Anime renovado: el banner superior ahora rota automáticamente entre varios animes destacados con botones Anterior y Siguiente, y se eliminó el botón redundante de buscador IMDb.',
      'Interfaz limpia en Android y Fire TV: ocultados los avisos de «Abrir en Firefox» dentro de la APK (se mantienen solo en navegador web), póster oficial de Band of Brothers corregido y banner de bienvenida en Inicio con actualización automática periódica.',
    ],
  },
  {
    version: '1.0.11',
    versionCode: 12,
    date: 'Dic 2026',
    title: 'Reproductor nativo ExoPlayer en Fire TV (cero pantallas negras) y pósteres uniformes en Mi Lista',
    highlights: [
      'Nuevo motor de reproducción 100% nativo en Fire TV (Android Media3 ExoPlayer por hardware): en lugar de depender del WebView de Fire OS para dibujar el video, La App captura el flujo directo y lo reproduce en una superficie de hardware nativa de Android, eliminando por completo las pantallas negras con audio, los recortes a mitad de pantalla y los menús atascados de El Sitio.',
      'Control remoto nativo en Fire TV durante la reproducción: OK pausa/reanuda, Izquierda/Derecha adelantan o retroceden 10s, Arriba/Abajo abren la barra limpia de La App con subtítulos en español, cambio de servidor y salida con guardado automático de progreso en la nube.',
      'Subtítulos en español sincronizados automáticamente sobre el reproductor nativo con botón de encendido/apagado rápido.',
      'Tamaño de pósteres corregido en «Mi Lista»: ahora usa la misma proporción y cuadrícula uniforme que Inicio, Películas, Series, Anime y Sagas.',
    ],
  },
  {
    version: '1.0.10',
    versionCode: 11,
    date: 'Dic 2026',
    title: 'Video sin recortes, fin de pantallas negras y controles auto-ocultables en Fire TV',
    highlights: [
      'Fin del recorte a mitad de pantalla y del video que se achicaba al mover el cursor: las capas ocultas del reproductor ahora se desmontan por completo y el desplazamiento del fondo se bloquea durante la reproducción.',
      'Protección contra pantalla negra con audio y subtítulos en Fire TV: el motor fuerza códec H.264 acelerado por hardware en lugar de pistas AV1/VP9/HEVC incompatibles con WebView.',
      'Auto-ocultado automático del menú propio de El Sitio: los botones de pausa, barra de tiempo y controles de El Sitio desaparecen solos a los 3 segundos de iniciar el video.',
      'Nuevo botón «Pantalla» en la barra de reproducción de Fire TV para pasar al modo de pantalla completa nativa por hardware de Android con un clic.',
    ],
  },
  {
    version: '1.0.9',
    versionCode: 10,
    date: 'Dic 2026',
    title: 'Escudo anti-QR real en Fire TV, video 100% pantalla completa y foco visible',
    highlights: [
      'Escudo anti-QR reparado en Fire TV: ahora intercepta los encabezados de WebView en Fire OS y elimina el script de 67 KB y capas blancas QR antes de que aparezcan.',
      'Video a pantalla completa real en Fire TV: corregido el error que mostraba el video solo en la mitad superior de la pantalla.',
      'Desplazamiento sincronizado en Inicio, Anime y Sagas: la pantalla acompaña siempre al cursor de forma instantánea sin quedarse congelada.',
      'Foco visual dorado interior y exterior en toda La App para saber siempre exactamente dónde está el selector incluso en tarjetas contraídas.',
      'Sagas navegables en cualquier estado: el control baja y sube por todas las sagas aunque estén contraídas o filtradas por género.',
      'Navegación completa en Anime: baja y sube libremente desde «Todos», cualquier género, buscador y filas inferiores sin tener que salir al menú.',
    ],
  },
  {
    version: '1.0.8',
    versionCode: 9,
    date: 'Dic 2026',
    title: 'Gran actualización de navegación TV, IMDb real y carga progresiva',
    highlights: [
      'Selector de Sagas corregido: el cursor recorre todos los títulos sin quedarse trabado arriba.',
      'Botón Atrás inteligente: al volver desde Sagas o cualquier categoría regresa a la misma sección en el menú lateral.',
      'Filtro de géneros en Anime reparado: ahora bajas desde los géneros directo hacia los títulos filtrados.',
      'Botón «Cargar más» progresivo en IMDb Top, filtros por género, Anime y categorías para explorar cientos de títulos sin saturar la memoria.',
      'Barra de reproducción en Fire TV limpia y totalmente navegable: botón «Salir» y «Cambiar Servidor» accesibles con el control y sin el ajuste de Escudo en pantalla.',
      'Selector de episodios en series con botones «Cerrar» y «Atrás» que regresan a la reproducción sin cortarla.',
      'Opiniones destacadas reales de IMDb con aviso de spoilers y géneros oficiales de IMDb sincronizados.',
      'Traducción instantánea de fichas y sinopsis en menos de un segundo.',
      'Botones Anterior y Siguiente en el banner principal de Fire TV y desplazamiento sincronizado en carruseles.',
      'Tráiler oficial a pantalla completa en Fire TV y escudo reforzado contra superposiciones QR.',
      'Nuevo icono «Cinta Dorada» con banner HD para Fire TV y comparativa «Origen → Actual» en Ajustes.',
      'Registro de cambios integrado dentro de La App.',
    ],
  },
  {
    version: '1.0.7',
    versionCode: 8,
    date: 'Nov 2026',
    title: 'Estabilidad Fire TV y vinculación QR mejorada',
    highlights: [
      'Mejoras de rendimiento y control en el reproductor de video de Fire TV.',
      'Sincronización de cuenta Google mediante código QR más rápida desde el teléfono.',
      'Número de versión visible en el menú lateral y en Ajustes.',
    ],
  },
  {
    version: '1.0.6',
    versionCode: 7,
    date: 'Oct 2026',
    title: 'Reproductor TV inmersivo, Anime y Sagas',
    highlights: [
      'Reproductor a pantalla completa sin marcos en televisores.',
      'Hub dedicado de Anime con búsqueda, tendencias y temporadas.',
      'Sección de Sagas cinematográficas organizadas por niveles y colecciones.',
      'Modo Niños protegido con PIN parental.',
    ],
  },
  {
    version: '1.0.5',
    versionCode: 6,
    date: 'Sep 2026',
    title: 'Bóveda sincronizada en la nube y perfiles',
    highlights: [
      'Sincronización en la nube con cifrado para historial, progreso y listas personalizadas.',
      'Soporte de múltiples perfiles familiares con preferencias de subtítulos independientes.',
      'Envío directo «Ver en mi TV» desde el celular hacia la pantalla grande.',
    ],
  },
  {
    version: '1.0.0',
    versionCode: 1,
    date: 'Ago 2026',
    title: 'Lanzamiento inicial de La App',
    highlights: [
      'Catálogo completo conectado a IMDb con películas, series y búsqueda instantánea.',
      'Reproductor multi-servidor con subtítulos en español e inglés.',
      'Aplicación web instalable (PWA) y versión nativa universal para Android y Fire TV.',
    ],
  },
];
