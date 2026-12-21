export type UiLanguage = 'es' | 'en' | 'pt';
export type SubtitleFontSize = 'normal' | 'large' | 'tv';
export type SubtitleTextColor = 'white' | 'yellow' | 'amber' | 'cyan' | 'green';
export type SubtitleBgStyle = 'dark' | 'solid' | 'subtle' | 'none';
export type SubtitleFontFamily = 'sans' | 'serif' | 'mono';
export type SubtitleEdgeStyle = 'shadow' | 'outline' | 'none';
export type SubtitlePosition = 'bottom' | 'raised' | 'top';

export interface SubtitleAppearance {
  fontSize: SubtitleFontSize;
  textColor: SubtitleTextColor;
  bgStyle: SubtitleBgStyle;
  fontFamily: SubtitleFontFamily;
  edgeStyle: SubtitleEdgeStyle;
  position: SubtitlePosition;
}

export const DEFAULT_SUBTITLE_APPEARANCE: SubtitleAppearance = {
  fontSize: 'large',
  textColor: 'white',
  bgStyle: 'dark',
  fontFamily: 'sans',
  edgeStyle: 'shadow',
  position: 'bottom'
};

export const SUBTITLE_STYLE_PRESETS: Array<{
  id: string;
  label: string;
  style: SubtitleAppearance;
}> = [
  {
    id: 'cinema',
    label: 'Cine Clásico',
    style: {
      fontSize: 'large',
      textColor: 'white',
      bgStyle: 'dark',
      fontFamily: 'sans',
      edgeStyle: 'shadow',
      position: 'bottom'
    }
  },
  {
    id: 'yellow_tv',
    label: 'Amarillo TV',
    style: {
      fontSize: 'large',
      textColor: 'yellow',
      bgStyle: 'none',
      fontFamily: 'sans',
      edgeStyle: 'outline',
      position: 'bottom'
    }
  },
  {
    id: 'high_contrast',
    label: 'Alto Contraste',
    style: {
      fontSize: 'tv',
      textColor: 'yellow',
      bgStyle: 'solid',
      fontFamily: 'sans',
      edgeStyle: 'shadow',
      position: 'raised'
    }
  },
  {
    id: 'minimal',
    label: 'Minimalista',
    style: {
      fontSize: 'normal',
      textColor: 'white',
      bgStyle: 'subtle',
      fontFamily: 'serif',
      edgeStyle: 'shadow',
      position: 'bottom'
    }
  }
];

export function normalizeSubtitleAppearance(
  raw?: Partial<SubtitleAppearance> | null,
  fallbackFontSize: SubtitleFontSize = 'large'
): SubtitleAppearance {
  const fontSize: SubtitleFontSize =
    raw?.fontSize === 'normal' || raw?.fontSize === 'tv' || raw?.fontSize === 'large'
      ? raw.fontSize
      : fallbackFontSize;
  const textColor: SubtitleTextColor =
    raw?.textColor === 'yellow' ||
    raw?.textColor === 'amber' ||
    raw?.textColor === 'cyan' ||
    raw?.textColor === 'green'
      ? raw.textColor
      : 'white';
  const bgStyle: SubtitleBgStyle =
    raw?.bgStyle === 'solid' || raw?.bgStyle === 'subtle' || raw?.bgStyle === 'none'
      ? raw.bgStyle
      : 'dark';
  const fontFamily: SubtitleFontFamily =
    raw?.fontFamily === 'serif' || raw?.fontFamily === 'mono' ? raw.fontFamily : 'sans';
  const edgeStyle: SubtitleEdgeStyle =
    raw?.edgeStyle === 'outline' || raw?.edgeStyle === 'none' ? raw.edgeStyle : 'shadow';
  const position: SubtitlePosition =
    raw?.position === 'raised' || raw?.position === 'top' ? raw.position : 'bottom';
  return { fontSize, textColor, bgStyle, fontFamily, edgeStyle, position };
}

export interface UserUiPreferences {
  uiLanguage: UiLanguage;
  subtitleLanguage: string;
  subtitleDsLang: string;
  subtitleFontSize: SubtitleFontSize;
  subtitleStyle: SubtitleAppearance;
}

export const UI_PREFS_STORAGE_KEY = 'cinestream_ui_prefs_v1';

export const DEFAULT_UI_PREFERENCES: UserUiPreferences = {
  uiLanguage: 'es',
  subtitleLanguage: 'Español',
  subtitleDsLang: 'es,en',
  subtitleFontSize: 'large',
  subtitleStyle: DEFAULT_SUBTITLE_APPEARANCE
};

export const UI_LANGUAGE_OPTIONS: Array<{
  code: UiLanguage;
  label: string;
  nativeLabel: string;
}> = [
  { code: 'es', label: 'Español', nativeLabel: 'Español' },
  { code: 'en', label: 'Inglés', nativeLabel: 'English' },
  { code: 'pt', label: 'Portugués', nativeLabel: 'Português' }
];

export const SUBTITLE_LANGUAGE_PRESETS: Array<{
  language: string;
  dsLang: string;
  shortCode: string;
}> = [
  { language: 'Español', dsLang: 'es,en', shortCode: 'ES' },
  { language: 'Español (Latinoamérica)', dsLang: 'es,en', shortCode: 'ES-LA' },
  { language: 'Inglés', dsLang: 'en,es', shortCode: 'EN' },
  { language: 'Portugués', dsLang: 'pt,es', shortCode: 'PT' },
  { language: 'Francés', dsLang: 'fr,en', shortCode: 'FR' },
  { language: 'Italiano', dsLang: 'it,en', shortCode: 'IT' },
  { language: 'Alemán', dsLang: 'de,en', shortCode: 'DE' }
];

export function readStoredUiPreferences(): UserUiPreferences {
  try {
    const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserUiPreferences>;
      const uiLanguage: UiLanguage =
        parsed.uiLanguage === 'en' || parsed.uiLanguage === 'pt' ? parsed.uiLanguage : 'es';
      const subtitleFontSize: SubtitleFontSize =
        parsed.subtitleFontSize === 'normal' || parsed.subtitleFontSize === 'tv'
          ? parsed.subtitleFontSize
          : 'large';
      const subtitleStyle = normalizeSubtitleAppearance(parsed.subtitleStyle, subtitleFontSize);
      return {
        uiLanguage,
        subtitleLanguage: parsed.subtitleLanguage || DEFAULT_UI_PREFERENCES.subtitleLanguage,
        subtitleDsLang: parsed.subtitleDsLang || DEFAULT_UI_PREFERENCES.subtitleDsLang,
        subtitleFontSize: subtitleStyle.fontSize,
        subtitleStyle
      };
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_UI_PREFERENCES;
}

export function saveStoredUiPreferences(prefs: UserUiPreferences): void {
  try {
    localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage error
  }
}

export interface UiDictionary {
  nav: {
    explore: string;
    trending: string;
    anime: string;
    dramas: string;
    sports: string;
    lists: string;
    settings: string;
    mobileImdb: string;
    mobileLists: string;
    searchImdbCta: string;
  };
  statusBar: {
    elSitio: string;
    nativeFirefox: string;
    proxyAntiAd: string;
    sandboxHtml5: string;
    tvMode: string;
    active: string;
    normal: string;
    e2eeActive: string;
    activateSync: string;
    legalNotice: string;
  };
  home: {
    playNow: string;
    moreDetails: string;
    continueWatching: string;
    trendingMovies: string;
    trendingSeries: string;
    topImdb: string;
    featuredAnime: string;
    mustWatchDocs: string;
    actionAdventure: string;
    sciFiFuture: string;
    comedyRomance: string;
    thrillerHorror: string;
    imdbBarTitle: string;
    imdbBarSubtitle: string;
    imdbBarPlaceholder: string;
    imdbBarButton: string;
    loading: string;
  };
  footer: {
    tagline: string;
    legalDisclaimer: string;
    domainsShortcut: string;
    syncShortcut: string;
  };
  detail: {
    translateSynopsis: string;
    translatingSynopsis: string;
    originalSynopsis: string;
  };
  settings: {
    pageTitle: string;
    pageSubtitle: string;
    tabs: {
      general: string;
      sync: string;
      domains: string;
      data: string;
    };
    uiLangTitle: string;
    uiLangDesc: string;
    quickTranslateBtn: string;
    subTitle: string;
    subDesc: string;
    subHonestNote: string;
    subSizeLabel: string;
    subSizeNormal: string;
    subSizeLarge: string;
    subSizeTv: string;
    tvSectionTitle: string;
    tvSectionDesc: string;
    tvModeToggleOn: string;
    tvModeToggleOff: string;
    animeBackupTitle: string;
    animeBackupDesc: string;
    saveDomain: string;
    savedFeedback: string;
    dataTitle: string;
    dataDesc: string;
    clearProgressBtn: string;
    clearProgressConfirm: string;
    cancel: string;
    resetPrefsBtn: string;
    legalBtn: string;
    legalDesc: string;
  };
}

export const UI_STRINGS: Record<UiLanguage, UiDictionary> = {
  es: {
    nav: {
      explore: 'Inicio',
      trending: 'Catálogo IMDb',
      anime: 'Anime',
      dramas: 'Dramas',
      sports: 'Deportes',
      lists: 'Mis Listas',
      settings: 'Ajustes',
      mobileImdb: 'IMDb',
      mobileLists: 'Listas',
      searchImdbCta: 'Buscar en IMDb'
    },
    statusBar: {
      elSitio: 'El Sitio:',
      nativeFirefox: 'Nativo Firefox (Sin Sandbox)',
      proxyAntiAd: 'Proxy Anti-Anuncios',
      sandboxHtml5: 'Sandbox HTML5',
      tvMode: 'Modo TV',
      active: 'Activo',
      normal: 'Normal',
      e2eeActive: 'E2EE Activo',
      activateSync: 'Activar Sync',
      legalNotice: 'Aviso Legal'
    },
    home: {
      playNow: 'Reproducir',
      moreDetails: 'Ver Ficha IMDb',
      continueWatching: 'Continuar Viendo',
      trendingMovies: 'Películas en Tendencia (IMDb)',
      trendingSeries: 'Series en Tendencia (IMDb)',
      topImdb: 'Top IMDb · Obras Maestras (8.5+ ★)',
      featuredAnime: 'Anime Destacado',
      mustWatchDocs: 'Documentales Imperdibles',
      actionAdventure: 'Cine de Acción y Aventura',
      sciFiFuture: 'Ciencia Ficción y Futurismo',
      comedyRomance: 'Comedia y Romance',
      thrillerHorror: 'Suspense, Crimen y Terror',
      imdbBarTitle: 'Abrir Cualquier Enlace o Código de IMDb en El Sitio',
      imdbBarSubtitle: 'Pega un enlace de IMDb o código ttXXXXXXX para abrir su ficha y reproductor.',
      imdbBarPlaceholder: 'Pegar enlace IMDb, código tt15239678 o buscar título...',
      imdbBarButton: 'Abrir Ficha IMDb',
      loading: 'Cargando...'
    },
    footer: {
      tagline: 'CineStream Vault · La App conectada con IMDb y El Sitio',
      legalDisclaimer: 'Aviso Legal y Descargo',
      domainsShortcut: 'Dominios de El Sitio',
      syncShortcut: 'Sincronización E2EE'
    },
    detail: {
      translateSynopsis: 'Traducir sinopsis',
      translatingSynopsis: 'Traduciendo...',
      originalSynopsis: 'Ver texto original'
    },
    settings: {
      pageTitle: 'Ajustes de La App',
      pageSubtitle:
        'Configura el idioma de la interfaz, subtitulado por defecto, sincronización cifrada entre dispositivos y dominios de El Sitio.',
      tabs: {
        general: 'Idioma y Subtítulos',
        sync: 'Sincronización E2EE',
        domains: 'Dominios y Fuentes',
        data: 'Datos y Legal'
      },
      uiLangTitle: 'Traducir Interfaz de Usuario',
      uiLangDesc:
        'Cambia el idioma de los menús, secciones y controles de La App al instante. Se sincroniza con tus otros dispositivos.',
      quickTranslateBtn: 'Cambiar rápido ES / EN',
      subTitle: 'Idioma y Estilo de Subtitulado',
      subDesc:
        'Define el idioma prioritario que se envía a El Sitio (ds_lang) y el idioma por defecto del Traductor IA y OpenSubtitles.',
      subHonestNote:
        'Nota técnica: el menú interno CC del reproductor de El Sitio depende de ellos, pero este ajuste configura automáticamente el idioma prioritario y el traductor de subtítulos externos.',
      subSizeLabel: 'Tamaño de subtítulos externos',
      subSizeNormal: 'Normal (Móvil)',
      subSizeLarge: 'Grande',
      subSizeTv: 'Extra Grande (TV / Fire Stick)',
      tvSectionTitle: 'Pantalla y Control Remoto (Fire Stick / TV)',
      tvSectionDesc:
        'Agranda la tipografía y refuerza los bordes de selección para navegar cómodamente con las flechas del control remoto.',
      tvModeToggleOn: 'Modo TV Activado',
      tvModeToggleOff: 'Activar Modo TV',
      animeBackupTitle: 'Dominio de Respaldo para Anime Externo',
      animeBackupDesc:
        'Se usa solo como último recurso si un anime muy específico aún no tiene ficha en IMDb / El Sitio.',
      saveDomain: 'Guardar dominio',
      savedFeedback: 'Guardado',
      dataTitle: 'Almacenamiento Local y Privacidad',
      dataDesc:
        'Administra el historial guardado en este navegador o restablece las preferencias de idioma y subtítulos.',
      clearProgressBtn: 'Limpiar historial "Continuar Viendo"',
      clearProgressConfirm: 'Confirmar: borrar historial local',
      cancel: 'Cancelar',
      resetPrefsBtn: 'Restablecer idioma y subtítulos',
      legalBtn: 'Leer Aviso Legal Completo',
      legalDesc:
        'Consulta el descargo de responsabilidad y cómo opera La App como agregador personal.'
    }
  },
  en: {
    nav: {
      explore: 'Home',
      trending: 'IMDb Catalog',
      anime: 'Anime',
      dramas: 'Dramas',
      sports: 'Sports',
      lists: 'My Lists',
      settings: 'Settings',
      mobileImdb: 'IMDb',
      mobileLists: 'Lists',
      searchImdbCta: 'Search IMDb'
    },
    statusBar: {
      elSitio: 'El Sitio:',
      nativeFirefox: 'Native Firefox (No Sandbox)',
      proxyAntiAd: 'Anti-Ad Proxy',
      sandboxHtml5: 'HTML5 Sandbox',
      tvMode: 'TV Mode',
      active: 'On',
      normal: 'Standard',
      e2eeActive: 'E2EE Active',
      activateSync: 'Enable Sync',
      legalNotice: 'Legal Notice'
    },
    home: {
      playNow: 'Play Now',
      moreDetails: 'IMDb Details',
      continueWatching: 'Continue Watching',
      trendingMovies: 'Trending Movies (IMDb)',
      trendingSeries: 'Trending Series (IMDb)',
      topImdb: 'Top IMDb · Masterpieces (8.5+ ★)',
      featuredAnime: 'Featured Anime',
      mustWatchDocs: 'Must-Watch Documentaries',
      actionAdventure: 'Action & Adventure',
      sciFiFuture: 'Sci-Fi & Futurism',
      comedyRomance: 'Comedy & Romance',
      thrillerHorror: 'Thriller, Crime & Horror',
      imdbBarTitle: 'Open Any IMDb Link or Code on El Sitio',
      imdbBarSubtitle: 'Paste an IMDb link or ttXXXXXXX code to open its details and player.',
      imdbBarPlaceholder: 'Paste IMDb link, tt15239678 code, or search title...',
      imdbBarButton: 'Open IMDb Title',
      loading: 'Loading...'
    },
    footer: {
      tagline: 'CineStream Vault · Connected to IMDb & El Sitio',
      legalDisclaimer: 'Legal Notice & Disclaimer',
      domainsShortcut: 'El Sitio Domains',
      syncShortcut: 'E2EE Device Sync'
    },
    detail: {
      translateSynopsis: 'Translate synopsis',
      translatingSynopsis: 'Translating...',
      originalSynopsis: 'Show original text'
    },
    settings: {
      pageTitle: 'App Settings',
      pageSubtitle:
        'Configure UI language, default subtitle preferences, zero-knowledge multi-device sync, and El Sitio domains.',
      tabs: {
        general: 'Language & Subtitles',
        sync: 'E2EE Sync',
        domains: 'Domains & Sources',
        data: 'Data & Legal'
      },
      uiLangTitle: 'Translate User Interface',
      uiLangDesc:
        'Switch menus, sections, and controls across the entire app immediately. Syncs across your linked devices.',
      quickTranslateBtn: 'Quick Toggle ES / EN',
      subTitle: 'Default Subtitle Language & Style',
      subDesc:
        'Sets the preferred language sent to El Sitio (ds_lang) and the default target language for AI Translation & OpenSubtitles.',
      subHonestNote:
        'Technical note: El Sitio controls its own internal CC menu, while this setting configures the priority language parameter and external AI-translated subtitles.',
      subSizeLabel: 'External subtitle text size',
      subSizeNormal: 'Normal (Mobile)',
      subSizeLarge: 'Large',
      subSizeTv: 'Extra Large (TV / Fire Stick)',
      tvSectionTitle: 'Display & Remote Control (Fire Stick / TV)',
      tvSectionDesc:
        'Enlarges typography and highlights focus rings for comfortable D-Pad navigation from the couch.',
      tvModeToggleOn: 'TV Mode Enabled',
      tvModeToggleOff: 'Enable TV Mode',
      animeBackupTitle: 'External Anime Backup Domain',
      animeBackupDesc:
        'Used only as a fallback if a rare anime title is not yet indexed on IMDb / El Sitio.',
      saveDomain: 'Save domain',
      savedFeedback: 'Saved',
      dataTitle: 'Local Storage & Privacy',
      dataDesc:
        'Manage local watch history stored on this device or reset UI and subtitle preferences.',
      clearProgressBtn: 'Clear "Continue Watching" history',
      clearProgressConfirm: 'Confirm: delete local history',
      cancel: 'Cancel',
      resetPrefsBtn: 'Reset language & subtitles',
      legalBtn: 'Read Full Legal Notice',
      legalDesc:
        'Review the personal-use disclaimer and how the app links to external public providers.'
    }
  },
  pt: {
    nav: {
      explore: 'Início',
      trending: 'Catálogo IMDb',
      anime: 'Anime',
      dramas: 'Dramas',
      sports: 'Esportes',
      lists: 'Minhas Listas',
      settings: 'Ajustes',
      mobileImdb: 'IMDb',
      mobileLists: 'Listas',
      searchImdbCta: 'Buscar no IMDb'
    },
    statusBar: {
      elSitio: 'El Sitio:',
      nativeFirefox: 'Firefox Nativo (Sem Sandbox)',
      proxyAntiAd: 'Proxy Anti-Anúncios',
      sandboxHtml5: 'Sandbox HTML5',
      tvMode: 'Modo TV',
      active: 'Ativo',
      normal: 'Normal',
      e2eeActive: 'E2EE Ativo',
      activateSync: 'Ativar Sync',
      legalNotice: 'Aviso Legal'
    },
    home: {
      playNow: 'Assistir',
      moreDetails: 'Detalhes IMDb',
      continueWatching: 'Continuar Assistindo',
      trendingMovies: 'Filmes em Alta (IMDb)',
      trendingSeries: 'Séries em Alta (IMDb)',
      topImdb: 'Top IMDb · Obras-Primas (8.5+ ★)',
      featuredAnime: 'Animes em Destaque',
      mustWatchDocs: 'Documentários Imperdíveis',
      actionAdventure: 'Ação e Aventura',
      sciFiFuture: 'Ficção Científica',
      comedyRomance: 'Comédia e Romance',
      thrillerHorror: 'Suspense, Crime e Terror',
      imdbBarTitle: 'Abrir Qualquer Link ou Código IMDb no El Sitio',
      imdbBarSubtitle: 'Cole um link do IMDb ou código ttXXXXXXX para abrir detalhes e player.',
      imdbBarPlaceholder: 'Colar link IMDb, código tt15239678 ou buscar título...',
      imdbBarButton: 'Abrir Título IMDb',
      loading: 'Carregando...'
    },
    footer: {
      tagline: 'CineStream Vault · Conectado ao IMDb e El Sitio',
      legalDisclaimer: 'Aviso Legal e Termos',
      domainsShortcut: 'Domínios do El Sitio',
      syncShortcut: 'Sincronização E2EE'
    },
    detail: {
      translateSynopsis: 'Traduzir sinopse',
      translatingSynopsis: 'Traduzindo...',
      originalSynopsis: 'Ver texto original'
    },
    settings: {
      pageTitle: 'Ajustes do App',
      pageSubtitle:
        'Configure o idioma da interface, legendas padrão, sincronização criptografada e domínios do El Sitio.',
      tabs: {
        general: 'Idioma e Legendas',
        sync: 'Sincronização E2EE',
        domains: 'Domínios e Fontes',
        data: 'Dados e Legal'
      },
      uiLangTitle: 'Traduzir Interface do Usuário',
      uiLangDesc:
        'Altere o idioma dos menus, seções e botões do app na hora. Sincroniza com seus outros dispositivos.',
      quickTranslateBtn: 'Alternar rápido ES / EN',
      subTitle: 'Idioma e Estilo das Legendas',
      subDesc:
        'Define o idioma prioritário enviado ao El Sitio (ds_lang) e o idioma padrão do Tradutor IA e OpenSubtitles.',
      subHonestNote:
        'Nota técnica: o menu interno CC do player do El Sitio depende deles, mas este ajuste configura automaticamente a prioridade de idioma e o tradutor de legendas externas.',
      subSizeLabel: 'Tamanho das legendas externas',
      subSizeNormal: 'Normal (Celular)',
      subSizeLarge: 'Grande',
      subSizeTv: 'Extra Grande (TV / Fire Stick)',
      tvSectionTitle: 'Tela e Controle Remoto (Fire Stick / TV)',
      tvSectionDesc:
        'Aumenta a tipografia e o destaque de foco para navegar facilmente com as setas do controle remoto.',
      tvModeToggleOn: 'Modo TV Ativado',
      tvModeToggleOff: 'Ativar Modo TV',
      animeBackupTitle: 'Domínio de Backup para Anime Externo',
      animeBackupDesc:
        'Usado apenas como alternativa se um anime raro ainda não existir no IMDb / El Sitio.',
      saveDomain: 'Salvar domínio',
      savedFeedback: 'Salvo',
      dataTitle: 'Armazenamento Local e Privacidade',
      dataDesc:
        'Gerencie o histórico salvo neste dispositivo ou restaure as preferências de idioma e legendas.',
      clearProgressBtn: 'Limpar histórico "Continuar Assistindo"',
      clearProgressConfirm: 'Confirmar: apagar histórico local',
      cancel: 'Cancelar',
      resetPrefsBtn: 'Restaurar idioma e legendas',
      legalBtn: 'Ler Aviso Legal Completo',
      legalDesc:
        'Consulte o termo de responsabilidade e o funcionamento do app como agregador pessoal.'
    }
  }
};
