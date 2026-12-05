export interface EpisodeInfo {
  episode: number;
  title: string;
  duration: string;
  overview?: string;
}

export interface ImdbUserReview {
  id: string;
  author: string;
  date: string;
  rating: number;
  headline: string;
  body: string;
  helpfulCount: string;
  spoiler?: boolean;
}

export type StreamingPlatformId =
  | 'all'
  | 'Netflix'
  | 'Disney+'
  | 'Prime Video'
  | 'Max'
  | 'Apple TV+'
  | 'Hulu'
  | 'Paramount+';

export interface GalleryPhoto {
  url: string;
  caption: string;
  tag: string;
  isPoster?: boolean;
}

export interface MediaItem {
  imdbId: string;
  title: string;
  originalTitle?: string;
  type: 'movie' | 'series';
  year: string;
  imdbRating: string;
  imdbVotes?: string;
  metascore?: string;
  contentRating?: string;
  streamingService?: Exclude<StreamingPlatformId, 'all'>;
  genres: string[];
  runtime: string;
  synopsis: string;
  director?: string;
  writer?: string;
  cast: string;
  posterUrl?: string;
  backdropUrl?: string;
  gallery?: GalleryPhoto[];
  trailerYoutubeId?: string;
  accentTone: 'amber' | 'teal' | 'crimson' | 'indigo' | 'emerald' | 'slate';
  streamQuality?: string;
  trendingRank?: number;
  totalSeasons?: number;
  seasons?: Record<number, EpisodeInfo[]>;
  imdbReviews?: ImdbUserReview[];
}

export const HERO_MEDIA_IMAGE = '/src/assets/images/hero_dune_desert_cinema_1796006967912.jpg';

export const POPULAR_STREAMING_SERVICES: Array<{
  id: Exclude<StreamingPlatformId, 'all'>;
  name: string;
  brandColor: string;
  textColor: string;
  tagline: string;
}> = [
  {
    id: 'Netflix',
    name: 'NETFLIX',
    brandColor: '#E50914',
    textColor: '#E50914',
    tagline: 'Originales y Tendencias'
  },
  {
    id: 'Disney+',
    name: 'Disney+',
    brandColor: '#0063E5',
    textColor: '#1E3A8A',
    tagline: 'Marvel · Star Wars · Pixar'
  },
  {
    id: 'Prime Video',
    name: 'prime video',
    brandColor: '#00A8E1',
    textColor: '#0284C7',
    tagline: 'Cine y Series Amazon'
  },
  {
    id: 'Max',
    name: 'max',
    brandColor: '#002BE7',
    textColor: '#1D4ED8',
    tagline: 'HBO Prestige & Warner'
  },
  {
    id: 'Apple TV+',
    name: 'Apple TV+',
    brandColor: '#1E293B',
    textColor: '#0F172A',
    tagline: 'Sci-Fi & Drama Original'
  },
  {
    id: 'Hulu',
    name: 'hulu',
    brandColor: '#1CE783',
    textColor: '#15803D',
    tagline: 'Series FX & Originales'
  },
  {
    id: 'Paramount+',
    name: 'Paramount+',
    brandColor: '#0064FF',
    textColor: '#0044CC',
    tagline: 'Paramount · Showtime · Cine'
  }
];

export const INITIAL_IMDB_CATALOG: MediaItem[] = [
  {
    imdbId: 'tt15239678',
    title: 'Dune: Parte Dos',
    originalTitle: 'Dune: Part Two',
    type: 'movie',
    year: '2024',
    imdbRating: '8.5',
    imdbVotes: '568.420 votos',
    metascore: '79',
    contentRating: 'PG-13',
    streamingService: 'Max',
    genres: ['Ciencia Ficción', 'Aventura', 'Acción', 'Drama'],
    runtime: '2h 46m',
    synopsis:
      'Paul Atreides se une a Chani y a los Fremen mientras busca venganza contra los conspiradores que destruyeron a su familia, enfrentándose a una elección entre el amor de su vida y el destino del universo conocido.',
    director: 'Denis Villeneuve',
    cast: 'Timothée Chalamet, Zendaya, Rebecca Ferguson, Javier Bardem',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BNTc0YmQxMjEtODI5MC00NjFiLTlkMWUtOGQ5NjFmYWUyZGJhXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/eZ239CUp1d6OryZEBPnO2n87gMG.jpg',
    accentTone: 'amber',
    trendingRank: 1,
    imdbReviews: [
      {
        id: 'rev-dune-1',
        author: 'Cinephile_IMAX70',
        date: 'Marzo 2024',
        rating: 10,
        headline: 'Una obra maestra monumental de la ciencia ficción moderna',
        body: 'Denis Villeneuve logra lo que parecía imposible: superar la primera entrega en escala épica e intimidad emocional. La fotografía de Greig Fraser en el desierto de Arrakis y la partitura de Hans Zimmer hacen que cada escena se sienta histórica.',
        helpfulCount: '1.420 de 1.490 usuarios de IMDb encontraron útil este comentario'
      },
      {
        id: 'rev-dune-2',
        author: 'MarcoValerio_Critica',
        date: 'Abril 2024',
        rating: 9,
        headline: 'El estándar de oro del cine espectáculo contemporáneo',
        body: 'La evolución de Paul Atreides y el peso político y religioso de las Bene Gesserit están retratados con una madurez rarísima en superproducciones actuales. Imprescindible en pantalla grande con buen sonido.',
        helpfulCount: '845 de 890 usuarios de IMDb encontraron útil este comentario'
      }
    ]
  },
  {
    imdbId: 'tt1856101',
    title: 'Blade Runner 2049',
    originalTitle: 'Blade Runner 2049',
    type: 'movie',
    year: '2017',
    imdbRating: '8.0',
    imdbVotes: '692.100 votos',
    metascore: '81',
    contentRating: 'R',
    streamingService: 'Netflix',
    genres: ['Ciencia Ficción', 'Thriller', 'Misterio', 'Acción'],
    runtime: '2h 44m',
    synopsis:
      'El descubrimiento por parte del joven Blade Runner K de un secreto largamente enterrado tiene el potencial de sumir lo que queda de la sociedad en el caos, llevándolo a buscar a Rick Deckard, desaparecido durante treinta años.',
    director: 'Denis Villeneuve',
    cast: 'Ryan Gosling, Harrison Ford, Ana de Armas, Sylvia Hoeks',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BNzA1Njg4NzYxOV5BMl5BanBnXkFtZTgwODk5NjU3MzI@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg',
    accentTone: 'teal',
    trendingRank: 2,
    imdbReviews: [
      {
        id: 'rev-br-1',
        author: 'RogerDeakinsFan',
        date: 'Octubre 2017',
        rating: 10,
        headline: 'Cada fotograma merece estar enmarcado en un museo',
        body: 'Una secuela que respeta profundamente el clásico de 1982 mientras expande sus preguntas filosóficas sobre qué nos hace humanos. La atmósfera neo-noir bajo la lluvia y la nieve es hipnótica.',
        helpfulCount: '2.110 de 2.240 usuarios de IMDb encontraron útil este comentario'
      },
      {
        id: 'rev-br-2',
        author: 'NeoTokyoWatcher',
        date: 'Enero 2023',
        rating: 9,
        headline: 'Cine negro futurista sin concesiones comerciales',
        body: 'Ryan Gosling transmite una melancolía contenida brillante y el regreso de Harrison Ford aporta un cierre emocional poderoso.',
        helpfulCount: '612 de 645 usuarios de IMDb encontraron útil este comentario'
      }
    ]
  },
  {
    imdbId: 'tt11198330',
    title: 'La Casa del Dragón',
    originalTitle: 'House of the Dragon',
    type: 'series',
    year: '2022–',
    imdbRating: '8.4',
    imdbVotes: '448.900 votos',
    metascore: '73',
    contentRating: 'TV-MA',
    streamingService: 'Max',
    genres: ['Drama', 'Fantasía', 'Acción', 'Aventura'],
    runtime: '60m / ep',
    synopsis:
      'Crónica interna de la Casa Targaryen doscientos años antes de los sucesos de Poniente, narrando la guerra civil conocida como la Danza de los Dragones por la sucesión del Trono de Hierro.',
    director: 'Ryan Condal, George R.R. Martin',
    cast: 'Matt Smith, Emma D’Arcy, Olivia Cooke, Rhys Ifans',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BOWU2ZDA0M2EtNWEyYy00MWUwLWI4NjAtYzkxMDFjYzZkNGFiXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/577eXC8wFQT0eUrJcgznSiFPRmk.jpg',
    accentTone: 'crimson',
    trendingRank: 3,
    totalSeasons: 2,
    imdbReviews: [
      {
        id: 'rev-hotd-1',
        author: 'ValyrianSteel_ES',
        date: 'Julio 2024',
        rating: 9,
        headline: 'El regreso de la mejor intriga política y tragedia dinástica',
        body: 'Los diálogos en el Consejo Negro y el Consejo Verde recuperan la tensión de las primeras temporadas de Juego de Tronos, acompañados de batallas aéreas con dragones espectaculares.',
        helpfulCount: '930 de 980 usuarios de IMDb encontraron útil este comentario'
      }
    ],
    seasons: {
      1: [
        { episode: 1, title: 'Los herederos del dragón', duration: '66m', overview: 'Viserys organiza un torneo para celebrar el nacimiento de su segundo hijo.' },
        { episode: 2, title: 'El Príncipe Canalla', duration: '54m', overview: 'Rhaenyra se excede en el Consejo Privado mientras Daemon ocupa Rocadragón.' },
        { episode: 3, title: 'El segundo de su nombre', duration: '63m', overview: 'Daemon y la Serpiente Marina se enfrentan al Benefactor de los Cangrejos.' },
        { episode: 4, title: 'El Rey del Mar Estrecho', duration: '62m', overview: 'Daemon regresa a Desembarco del Rey y tienta a Rhaenyra a explorar la ciudad.' },
        { episode: 5, title: 'Iluminamos el camino', duration: '60m', overview: 'Daemon visita a su esposa en el Valle; Viserys y Rhaenyra negocian con los Velaryon.' },
        { episode: 6, title: 'La princesa y la reina', duration: '67m', overview: 'Diez años después, Rhaenyra lidia con las continuas especulaciones de Alicent.' },
        { episode: 7, title: 'Marcaderiva', duration: '58m', overview: 'Las familias se reúnen en Marcaderiva para un funeral; las tensiones estallan.' },
        { episode: 8, title: 'El Señor de las Mareas', duration: '68m', overview: 'Seis años después, la sucesión de Marcaderiva se convierte en una cuestión urgente.' },
        { episode: 9, title: 'El Consejo Verde', duration: '58m', overview: 'Mientras Alicent solicita ayuda a Cole y Aemond para buscar a Aegon, Otto reúne a las casas.' },
        { episode: 10, title: 'La Reina Negra', duration: '63m', overview: 'Mientras llora una trágica pérdida, Rhaenyra intenta mantener unido el reino.' }
      ],
      2: [
        { episode: 1, title: 'Hijo por hijo', duration: '59m', overview: 'Rhaenyra busca venganza contra Aemond; Daemon conspira en Desembarco del Rey.' },
        { episode: 2, title: 'Rhaenyra la Cruel', duration: '69m', overview: 'Otto planea poner al público en contra de Rhaenyra mientras Daemon cuestiona lealtades.' },
        { episode: 3, title: 'El molino ardiente', duration: '66m', overview: 'Viejos rencores resurgen mientras Rhaenys sugiere moderación en el Consejo Negro.' },
        { episode: 4, title: 'El Dragón Rojo y el Dorado', duration: '57m', overview: 'En ausencia de Rhaenyra y Daemon, Rhaenys intenta estabilizar el Consejo Negro en Reposo del Grajo.' },
        { episode: 5, title: 'Regente', duration: '62m', overview: 'Los Verdes consideran cómo llenar un vacío en su Consejo tras la batalla.' },
        { episode: 6, title: 'El pueblo llano', duration: '66m', overview: 'Con pocas opciones, Rhaenyra se embarca en una arriesgada búsqueda de nuevos jinetes.' },
        { episode: 7, title: 'La cosecha roja', duration: '65m', overview: 'Mientras Rhaenyra busca reclutar jinetes por medios poco convencionales, Daemon reúne señores.' },
        { episode: 8, title: 'La reina que siempre fue', duration: '70m', overview: 'Mientras Aemond se vuelve más volátil, ambos bandos se preparan para la guerra total.' }
      ]
    }
  },
  {
    imdbId: 'tt0816692',
    title: 'Interstellar',
    originalTitle: 'Interstellar',
    type: 'movie',
    year: '2014',
    imdbRating: '8.7',
    imdbVotes: '2,2M votos',
    metascore: '74',
    contentRating: 'PG-13',
    streamingService: 'Prime Video',
    genres: ['Ciencia Ficción', 'Drama', 'Aventura'],
    runtime: '2h 49m',
    synopsis:
      'Cuando la Tierra se vuelve inhabitable en el futuro, un granjero y ex piloto de la NASA, Joseph Cooper, recibe la misión de pilotar una nave espacial a través de un agujero de gusano para encontrar un nuevo planeta.',
    director: 'Christopher Nolan',
    cast: 'Matthew McConaughey, Anne Hathaway, Jessica Chastain, Michael Caine',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BYzdjMDAxZGItMjI2My00ODA1LTlkNzItOWFjMDU5ZDJlYWY3XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8sNiAPPYU14PUepFNeSNGUTiHW.jpg',
    accentTone: 'indigo',
    trendingRank: 4,
    imdbReviews: [
      {
        id: 'rev-inter-1',
        author: 'Gargantua_Horizon',
        date: 'Noviembre 2024',
        rating: 10,
        headline: 'Ciencia dura y emoción paterno-filial inolvidable',
        body: 'La secuencia de acoplamiento de la Endurance y el planeta de las olas gigantes siguen quitando el aliento diez años después de su estreno. Una experiencia cinematográfica total.',
        helpfulCount: '3.480 de 3.600 usuarios de IMDb encontraron útil este comentario'
      }
    ]
  },
  {
    imdbId: 'tt0780504',
    title: 'Drive: Fuga Nocturna',
    originalTitle: 'Drive',
    type: 'movie',
    year: '2011',
    imdbRating: '7.8',
    imdbVotes: '718.300 votos',
    metascore: '79',
    contentRating: 'R',
    streamingService: 'Prime Video',
    genres: ['Acción', 'Crimen', 'Thriller'],
    runtime: '1h 40m',
    synopsis:
      'Un misterioso especialista de cine de Hollywood y mecánico trabaja por las noches como conductor de fugas en atracos de alto riesgo hasta que intenta ayudar al marido de su vecina.',
    director: 'Nicolas Winding Refn',
    cast: 'Ryan Gosling, Carey Mulligan, Bryan Cranston, Oscar Isaac',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BYTFmNTFlOTAtNzEyNi00MWU2LTg3MGEtYjA2NWY3MDliNjlkXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/hoyAALgfmjMEK7O1wZ4r8wT91RP.jpg',
    accentTone: 'crimson',
    trendingRank: 5
  },
  {
    imdbId: 'tt2356777',
    title: 'True Detective: Tierra Nocturna',
    originalTitle: 'True Detective',
    type: 'series',
    year: '2014–2024',
    imdbRating: '8.9',
    imdbVotes: '681.500 votos',
    metascore: '87',
    contentRating: 'TV-MA',
    streamingService: 'Max',
    genres: ['Crimen', 'Misterio', 'Thriller', 'Drama'],
    runtime: '58m / ep',
    synopsis:
      'Antología criminal donde investigaciones policiales desentierran los secretos personales y profesionales de los detectives involucrados, desde los pantanos de Luisiana hasta la noche polar de Alaska.',
    director: 'Nic Pizzolatto, Issa López',
    cast: 'Matthew McConaughey, Woody Harrelson, Jodie Foster, Kali Reis',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BYjgwYzA1NWMtNDYyZi00ZGQyLWI5NTktMDYwZjE2OTIwZWEwXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/v8YFr8BbU9qsO8PYIulzTeM6Qk.jpg',
    accentTone: 'teal',
    trendingRank: 6,
    totalSeasons: 4,
    seasons: {
      1: [
        { episode: 1, title: 'La larga oscuridad brillante', duration: '58m' },
        { episode: 2, title: 'Viendo cosas', duration: '57m' },
        { episode: 3, title: 'La habitación cerrada', duration: '58m' },
        { episode: 4, title: 'Quién anda ahí', duration: '59m' },
        { episode: 5, title: 'El destino secreto de toda vida', duration: '57m' },
        { episode: 6, title: 'Casas encantadas', duration: '58m' },
        { episode: 7, title: 'Después de que te hayas ido', duration: '55m' },
        { episode: 8, title: 'Forma y vacío', duration: '56m' }
      ],
      4: [
        { episode: 1, title: 'Tierra Nocturna: Parte 1', duration: '59m' },
        { episode: 2, title: 'Tierra Nocturna: Parte 2', duration: '58m' },
        { episode: 3, title: 'Tierra Nocturna: Parte 3', duration: '56m' },
        { episode: 4, title: 'Tierra Nocturna: Parte 4', duration: '55m' },
        { episode: 5, title: 'Tierra Nocturna: Parte 5', duration: '58m' },
        { episode: 6, title: 'Tierra Nocturna: Parte 6', duration: '74m' }
      ]
    }
  },
  {
    imdbId: 'tt2788316',
    title: 'Shōgun',
    originalTitle: 'Shōgun',
    type: 'series',
    year: '2024',
    imdbRating: '8.7',
    imdbVotes: '198.400 votos',
    metascore: '85',
    contentRating: 'TV-MA',
    streamingService: 'Disney+',
    genres: ['Drama', 'Historia', 'Aventura', 'Acción'],
    runtime: '60m / ep',
    synopsis:
      'En el Japón del año 1600, en los albores de una guerra civil que definirá un siglo, Lord Yoshii Toranaga lucha por su vida mientras sus enemigos en el Consejo de Regentes se unen contra él.',
    director: 'Rachel Kondo, Justin Marks',
    cast: 'Hiroyuki Sanada, Cosmo Jarvis, Anna Sawai, Tadanobu Asano',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BZmJkMDRjYzEtMWI3Ny00OWE3LWJlNTItMGQ1MTQzMzc3NDY5XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/bwSmgmd90hCWwqOKQYTEraeOZhJ.jpg',
    accentTone: 'amber',
    trendingRank: 7,
    totalSeasons: 1,
    seasons: {
      1: [
        { episode: 1, title: 'Anjin', duration: '70m' },
        { episode: 2, title: 'Servidores de dos amos', duration: '60m' },
        { episode: 3, title: 'Mañana es mañana', duration: '54m' },
        { episode: 4, title: 'La empalizada óctuple', duration: '58m' },
        { episode: 5, title: 'Roto al puño', duration: '60m' },
        { episode: 6, title: 'Damas del mundo del sauce', duration: '57m' },
        { episode: 7, title: 'Una varita de tiempo', duration: '55m' },
        { episode: 8, title: 'El abismo de la vida', duration: '59m' },
        { episode: 9, title: 'Cielo carmesí', duration: '64m' },
        { episode: 10, title: 'Un sueño de un sueño', duration: '62m' }
      ]
    }
  },
  {
    imdbId: 'tt0903747',
    title: 'Breaking Bad',
    originalTitle: 'Breaking Bad',
    type: 'series',
    year: '2008–2013',
    imdbRating: '9.5',
    imdbVotes: '2,3M votos',
    metascore: '89',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Crimen', 'Drama', 'Thriller'],
    runtime: '49m / ep',
    synopsis:
      'Un profesor de química de secundaria diagnosticado con cáncer de pulmón inoperable recurre a la fabricación y venta de metanfetamina con un antiguo alumno para asegurar el futuro de su familia.',
    director: 'Vince Gilligan',
    cast: 'Bryan Cranston, Aaron Paul, Anna Gunn, Giancarlo Esposito',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMzU5ZGYzNmQtMTdhYy00OGRiLTg0NmQtYjVjNzliZTg1ZGE4XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
    accentTone: 'emerald',
    trendingRank: 8,
    totalSeasons: 5,
    seasons: {
      1: [
        { episode: 1, title: 'Piloto', duration: '58m' },
        { episode: 2, title: 'El gato está en la bolsa...', duration: '48m' },
        { episode: 3, title: '...y la bolsa está en el río', duration: '48m' },
        { episode: 4, title: 'El hombre con cáncer', duration: '48m' },
        { episode: 5, title: 'Materia Gris', duration: '48m' },
        { episode: 6, title: 'Un puñado de nada', duration: '48m' },
        { episode: 7, title: 'Un trato de tipo no violento', duration: '48m' }
      ],
      5: [
        { episode: 13, title: 'To’hajiilee', duration: '47m' },
        { episode: 14, title: 'Ozymandias', duration: '48m' },
        { episode: 15, title: 'Estado de granito', duration: '53m' },
        { episode: 16, title: 'Felina', duration: '55m' }
      ]
    }
  },
  {
    imdbId: 'tt11280740',
    title: 'Severance (Separación)',
    originalTitle: 'Severance',
    type: 'series',
    year: '2022–',
    imdbRating: '8.7',
    imdbVotes: '245.100 votos',
    metascore: '83',
    contentRating: 'TV-MA',
    streamingService: 'Apple TV+',
    genres: ['Ciencia Ficción', 'Misterio', 'Thriller', 'Drama'],
    runtime: '50m / ep',
    synopsis:
      'Mark lidera un equipo de oficinistas cuyos recuerdos han sido divididos quirúrgicamente entre su vida laboral y su vida personal, hasta que un misterioso colega aparece fuera del trabajo.',
    director: 'Dan Erickson, Ben Stiller',
    cast: 'Adam Scott, Britt Lower, John Turturro, Christopher Walken',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BZDI5YzJhODQtMzQyNy00YWNmLWIxMjUtNDBjNjA5YWRjMzExXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ixgFmf1X59PUZam2qbAfskx2gQr.jpg',
    accentTone: 'teal',
    trendingRank: 9,
    totalSeasons: 2,
    seasons: {
      1: [
        { episode: 1, title: 'Buenas noticias sobre el infierno', duration: '57m' },
        { episode: 2, title: 'Medio bucle', duration: '55m' },
        { episode: 3, title: 'En perpetuidad', duration: '53m' },
        { episode: 4, title: 'El tú que eres', duration: '46m' },
        { episode: 5, title: 'La sombría barbarie de Óptica y Diseño', duration: '43m' },
        { episode: 6, title: 'Al escondite', duration: '47m' },
        { episode: 7, title: 'Jazz desafiante', duration: '49m' },
        { episode: 8, title: '¿Qué hay para cenar?', duration: '48m' },
        { episode: 9, title: 'El nosotros que somos', duration: '40m' }
      ]
    }
  },
  {
    imdbId: 'tt15398776',
    title: 'Oppenheimer',
    originalTitle: 'Oppenheimer',
    type: 'movie',
    year: '2023',
    imdbRating: '8.3',
    imdbVotes: '842.000 votos',
    metascore: '90',
    contentRating: 'R',
    streamingService: 'Prime Video',
    genres: ['Drama', 'Historia', 'Thriller'],
    runtime: '3h 00m',
    synopsis:
      'La historia del científico estadounidense J. Robert Oppenheimer y su papel crucial al frente del Proyecto Manhattan en el desarrollo de la bomba atómica durante la Segunda Guerra Mundial.',
    director: 'Christopher Nolan',
    cast: 'Cillian Murphy, Emily Blunt, Matt Damon, Robert Downey Jr.',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BN2JkMDc5MGQtZjg3YS00NmFiLWIyZmQtZTJmNTM5MjVmYTQ4XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg',
    accentTone: 'amber',
    trendingRank: 10
  },
  {
    imdbId: 'tt0468569',
    title: 'El Caballero Oscuro',
    originalTitle: 'The Dark Knight',
    type: 'movie',
    year: '2008',
    imdbRating: '9.0',
    imdbVotes: '2,9M votos',
    metascore: '84',
    contentRating: 'PG-13',
    streamingService: 'Max',
    genres: ['Acción', 'Crimen', 'Drama', 'Thriller'],
    runtime: '2h 32m',
    synopsis:
      'Cuando la amenaza conocida como el Joker siembra el caos en Gotham, Batman debe aceptar una de las mayores pruebas psicológicas y físicas para luchar contra la injusticia.',
    director: 'Christopher Nolan',
    cast: 'Christian Bale, Heath Ledger, Aaron Eckhart, Gary Oldman',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMTMxNTMwODM0NF5BMl5BanBnXkFtZTcwODAyMTk2Mw@@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg',
    accentTone: 'indigo',
    trendingRank: 11
  },
  {
    imdbId: 'tt7366338',
    title: 'Chernobyl',
    originalTitle: 'Chernobyl',
    type: 'series',
    year: '2019',
    imdbRating: '9.3',
    imdbVotes: '912.000 votos',
    metascore: '82',
    contentRating: 'TV-MA',
    streamingService: 'Max',
    genres: ['Drama', 'Historia', 'Thriller', 'Terror'],
    runtime: '65m / ep',
    synopsis:
      'En abril de 1986, una explosión en la central nuclear de Chernóbil en la Unión Soviética se convierte en una de las peores catástrofes provocadas por el hombre en la historia.',
    director: 'Craig Mazin',
    cast: 'Jared Harris, Stellan Skarsgård, Emily Watson, Paul Ritter',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BNzU0OTI4YTQtNGQ1ZS00ZjA4LTg3MTMtZjkyZWNjN2RiZDJmXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/900tHlUYUkp7Ol04XFSoAaEIXcT.jpg',
    accentTone: 'slate',
    trendingRank: 12,
    totalSeasons: 1,
    seasons: {
      1: [
        { episode: 1, title: '1:23:45', duration: '59m' },
        { episode: 2, title: 'Por favor, mantengan la calma', duration: '65m' },
        { episode: 3, title: 'Ábrase de par en par, oh Tierra', duration: '64m' },
        { episode: 4, title: 'La felicidad de toda la humanidad', duration: '67m' },
        { episode: 5, title: 'Vichnaya Pamyat', duration: '72m' }
      ]
    }
  },
  {
    imdbId: 'tt0371746',
    title: 'Iron Man',
    originalTitle: 'Iron Man',
    type: 'movie',
    year: '2008',
    imdbRating: '7.9',
    imdbVotes: '1,1M votos',
    metascore: '79',
    contentRating: 'PG-13',
    streamingService: 'Disney+',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    runtime: '2h 06m',
    synopsis:
      'Tras permanecer cautivo en una cueva afgana, el multimillonario ingeniero Tony Stark construye una armadura motorizada única para combatir el mal y proteger al mundo.',
    director: 'Jon Favreau',
    cast: 'Robert Downey Jr., Gwyneth Paltrow, Terrence Howard, Jeff Bridges',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMTczNTI2ODUwOF5BMl5BanBnXkFtZTcwMTU0NTIzMw@@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/cKvDv2LpwVEqbdXWoQl4XgGN6le.jpg',
    accentTone: 'crimson',
    trendingRank: 13
  },
  {
    imdbId: 'tt13443470',
    title: 'Miércoles (Wednesday)',
    originalTitle: 'Wednesday',
    type: 'series',
    year: '2022–',
    imdbRating: '8.1',
    imdbVotes: '395.000 votos',
    metascore: '66',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Misterio', 'Fantasía', 'Comedia', 'Terror'],
    runtime: '50m / ep',
    synopsis:
      'Sigue los años de Miércoles Addams como estudiante en la Academia Nunca Más, donde intenta dominar su habilidad psíquica emergente y resolver el misterio que envolvió a sus padres.',
    director: 'Tim Burton, Alfred Gough, Miles Millar',
    cast: 'Jenna Ortega, Gwendoline Christie, Riki Lindhome, Christina Ricci',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BY2E1NDI5OWEtODJmYi00Nzg2LWI4MjUtODFiMTU2YWViOTU3XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/iHSwvRVsRyxpX7FE7GbviaDvgGZ.jpg',
    accentTone: 'indigo',
    trendingRank: 14,
    totalSeasons: 1,
    seasons: {
      1: [
        { episode: 1, title: 'El hijo del miércoles está lleno de dolor', duration: '59m' },
        { episode: 2, title: 'El dolor es el número más solitario', duration: '48m' },
        { episode: 3, title: 'Amigo o dolor', duration: '48m' },
        { episode: 4, title: 'Qué noche tan dolorosa', duration: '49m' }
      ]
    }
  },
  {
    imdbId: 'tt6263850',
    title: 'Deadpool y Lobezno',
    originalTitle: 'Deadpool & Wolverine',
    type: 'movie',
    year: '2024',
    imdbRating: '7.7',
    imdbVotes: '412.000 votos',
    metascore: '56',
    contentRating: 'R',
    streamingService: 'Disney+',
    genres: ['Acción', 'Comedia', 'Ciencia Ficción'],
    runtime: '2h 08m',
    synopsis:
      'La Autoridad de Variación Temporal saca a Deadpool de su vida tranquila y loembarca en una misión junto a un reacio Lobezno que cambiará la historia del multiverso.',
    director: 'Shawn Levy',
    cast: 'Ryan Reynolds, Hugh Jackman, Emma Corrin, Matthew Macfadyen',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BZTk5ODY0MmQtMzA3Ni00NGY1LThiYzItZThiNjFiNDM4MTM3XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/by8z9Fe8y7p4jo2YlW2SZDnptyT.jpg',
    accentTone: 'crimson',
    trendingRank: 15
  },
  {
    imdbId: 'tt2278388',
    title: 'El Gran Hotel Budapest',
    originalTitle: 'The Grand Budapest Hotel',
    type: 'movie',
    year: '2014',
    imdbRating: '8.1',
    imdbVotes: '912.000 votos',
    metascore: '88',
    contentRating: 'R',
    streamingService: 'Disney+',
    genres: ['Comedia', 'Aventura', 'Crimen'],
    runtime: '1h 39m',
    synopsis:
      'Un escritor se encuentra con el propietario de un antiguo hotel de lujo, quien le relata sus primeros años como botones bajo la tutela de un conserje excepcional.',
    director: 'Wes Anderson',
    cast: 'Ralph Fiennes, F. Murray Abraham, Mathieu Amalric, Saoirse Ronan',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMzM5NjUxOTEyMl5BMl5BanBnXkFtZTgwNjEyMDM0MDE@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/jK65srQczOKTpW62wPxwwKztGgE.jpg',
    accentTone: 'amber',
    trendingRank: 16
  },
  {
    imdbId: 'tt3783958',
    title: 'La La Land: La Ciudad de las Estrellas',
    originalTitle: 'La La Land',
    type: 'movie',
    year: '2016',
    imdbRating: '8.0',
    imdbVotes: '698.000 votos',
    metascore: '94',
    contentRating: 'PG-13',
    streamingService: 'Netflix',
    genres: ['Romance', 'Drama', 'Comedia'],
    runtime: '2h 08m',
    synopsis:
      'Mientras navegan por sus carreras en Los Ángeles, un pianista de jazz y una aspirante a actriz se enamoran mientras intentan reconciliar sus sueños con su relación.',
    director: 'Damien Chazelle',
    cast: 'Ryan Gosling, Emma Stone, Rosemarie DeWitt, J.K. Simmons',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMDllYjliOTUtMDJjZC00ODIzLWJmNGMtOWI2NzQxMjA2NzdlXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/nlPCdZlHtRNcF6C9hzUH4ebmV1w.jpg',
    accentTone: 'indigo',
    trendingRank: 17
  },
  {
    imdbId: 'tt18412256',
    title: 'Alien: Romulus',
    originalTitle: 'Alien: Romulus',
    type: 'movie',
    year: '2024',
    imdbRating: '7.2',
    imdbVotes: '215.000 votos',
    metascore: '64',
    contentRating: 'R',
    streamingService: 'Disney+',
    genres: ['Terror', 'Ciencia Ficción', 'Thriller'],
    runtime: '1h 59m',
    synopsis:
      'Mientras hurgan en las profundidades de una estación espacial abandonada, un grupo de jóvenes colonizadores espaciales se encuentra cara a cara con la forma de vida más aterradora del universo.',
    director: 'Fede Álvarez',
    cast: 'Cailee Spaeny, David Jonsson, Archie Renaux, Isabela Merced',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMDU0NjcwOGQtNjNjOS00NzQ3LWIwM2YtYWVmODZjMzQzN2ExXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/iYqSQaWDttQIQzsxg9xHyg0bttG.jpg',
    accentTone: 'teal',
    trendingRank: 18
  },
  // TOP IMDb CLASSICS
  {
    imdbId: 'tt0111161',
    title: 'Cadena Perpetua',
    originalTitle: 'The Shawshank Redemption',
    type: 'movie',
    year: '1994',
    imdbRating: '9.3',
    imdbVotes: '2.950.000 votos',
    metascore: '82',
    contentRating: 'R',
    streamingService: 'Max',
    genres: ['Drama', 'Crimen'],
    runtime: '2h 22m',
    synopsis:
      'Acusado injustamente del asesinato de su esposa, el banquero Andy Dufresne es condenado a cadena perpetua en la prisión de Shawshank, donde forja una amistad inquebrantable con Red y mantiene viva la esperanza.',
    director: 'Frank Darabont',
    cast: 'Tim Robbins, Morgan Freeman, Bob Gunton, William Sadler',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMDAyY2FhYjctNDc5OS00MDNlLThiMGUtY2UxYWVkNGY2ZjljXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/v8xVDqt8uCul3c3mgx4VpGCwxJC.jpg',
    accentTone: 'amber',
    trendingRank: 19
  },
  {
    imdbId: 'tt0068646',
    title: 'El Padrino',
    originalTitle: 'The Godfather',
    type: 'movie',
    year: '1972',
    imdbRating: '9.2',
    imdbVotes: '2.050.000 votos',
    metascore: '100',
    contentRating: 'R',
    streamingService: 'Prime Video',
    genres: ['Crimen', 'Drama'],
    runtime: '2h 55m',
    synopsis:
      'El envejecido patriarca de una dinastía del crimen organizado en Nueva York transfiere el control de su imperio clandestino a su hijo menor Michael, desencadenando una saga inolvidable de poder y lealtad.',
    director: 'Francis Ford Coppola',
    cast: 'Marlon Brando, Al Pacino, James Caan, Diane Keaton',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BNGEwYjgwOGQtYjg5ZS00Njc1LTk2ZGEtM2QwZWQ2NjdhZTE5XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ejdD20cdHNFAYAN2DlqPToXKyzx.jpg',
    accentTone: 'crimson',
    trendingRank: 20
  },
  // ANIME DESTACADO
  {
    imdbId: 'tt2560140',
    title: 'Ataque a los Titanes',
    originalTitle: 'Attack on Titan',
    type: 'series',
    year: '2013–2023',
    imdbRating: '9.1',
    imdbVotes: '545.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Fantasía', 'Drama'],
    runtime: '24m / ep',
    synopsis:
      'Tras ver su ciudad natal destruida y perder a su madre a manos de gigantescos Titanes, el joven Eren Yeager jura erradicarlos de la faz de la tierra junto al Cuerpo de Exploración.',
    cast: 'Yuki Kaji, Yui Ishikawa, Marina Inoue, Hiroshi Kamiya',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BZjliODY5MzQtMmViZC00MTZmLWFhMWMtMjMwM2I3OGY1MTRiXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg',
    accentTone: 'crimson',
    trendingRank: 22,
    totalSeasons: 4
  },
  {
    imdbId: 'tt0877057',
    title: 'Death Note',
    originalTitle: 'Death Note',
    type: 'series',
    year: '2006–2007',
    imdbRating: '8.9',
    imdbVotes: '398.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Anime', 'Misterio', 'Thriller', 'Crimen'],
    runtime: '24m / ep',
    synopsis:
      'Un estudiante prodigio japonés encuentra un cuaderno sobrenatural capaz de acabar con la vida de cualquier persona cuyo nombre escriba en él, desatando un duelo mental legendario contra el detective L.',
    cast: 'Mamoru Miyano, Kappei Yamaguchi, Shido Nakamura',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BYTgyZDhmMTEtZDFhNi00MTc4LTg3NjUtYWJlNGE5Mzk2NzMxXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/z8IPicmEKXUO4I2UDdMEqw7RqOE.jpg',
    accentTone: 'slate',
    trendingRank: 23,
    totalSeasons: 1
  },
  {
    imdbId: 'tt0388629',
    title: 'One Piece',
    originalTitle: 'One Piece',
    type: 'series',
    year: '1999–',
    imdbRating: '9.0',
    imdbVotes: '265.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Anime', 'Aventura', 'Acción', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Monkey D. Luffy zarpa con su tripulación de los Sombrero de Paja por el Grand Line en busca del mayor tesoro del mundo, el One Piece, para convertirse en el próximo Rey de los Piratas.',
    cast: 'Mayumi Tanaka, Kazuya Nakai, Akemi Okamura',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMTNjNGU4NTUtYmVjMy00YjRiLTkxMWUtNzZkMDNiYjZhNmViXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg',
    accentTone: 'amber',
    trendingRank: 24,
    totalSeasons: 21
  },
  {
    imdbId: 'tt9335498',
    title: 'Guardianes de la Noche',
    originalTitle: 'Demon Slayer: Kimetsu no Yaiba',
    type: 'series',
    year: '2019–',
    imdbRating: '8.6',
    imdbVotes: '175.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Fantasía', 'Aventura'],
    runtime: '24m / ep',
    synopsis:
      'Tras el ataque de un demonio a su familia, el joven Tanjiro emprende un peligroso camino como cazador de demonios para encontrar una cura que devuelva la humanidad a su hermana Nezuko.',
    cast: 'Natsuki Hanae, Akari Kito, Hiro Shimono, Yoshitsugu Matsuoka',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMWU1OGEwNmQtNGM3MS00YTYyLThmYmMtN2FjYzQzNzNmNTE0XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/3GQKYh6Trm8pxd2AypovoYQf4Ay.jpg',
    accentTone: 'teal',
    trendingRank: 25,
    totalSeasons: 4
  },
  {
    imdbId: 'tt0245429',
    title: 'El Viaje de Chihiro',
    originalTitle: 'Spirited Away',
    type: 'movie',
    year: '2001',
    imdbRating: '8.6',
    imdbVotes: '872.000 votos',
    metascore: '96',
    contentRating: 'PG',
    streamingService: 'Netflix',
    genres: ['Anime', 'Fantasía', 'Aventura'],
    runtime: '2h 05m',
    synopsis:
      'Durante una mudanza familiar, la pequeña Chihiro entra por error en un mundo mágico gobernado por dioses, brujas y espíritus, donde deberá encontrar el valor para liberar a sus padres.',
    director: 'Hayao Miyazaki',
    cast: 'Rumi Hiiragi, Miyu Irino, Mari Natsuki',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BNTEyNmEwOWUtYzkyOC00ZTQ4LTllZmUtMjk0Y2YwOGUzYjRiXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/m4TUa2ciEWSlk37rOsjiSIvZDXE.jpg',
    accentTone: 'emerald',
    trendingRank: 26
  },
  // DOCUMENTALES IMPERDIBLES
  {
    imdbId: 'tt5491994',
    title: 'Planeta Tierra II',
    originalTitle: 'Planet Earth II',
    type: 'series',
    year: '2016',
    imdbRating: '9.5',
    imdbVotes: '162.000 votos',
    contentRating: 'TV-G',
    streamingService: 'Prime Video',
    genres: ['Documental', 'Aventura'],
    runtime: '50m / ep',
    synopsis:
      'David Attenborough regresa con una obra maestra visual en ultra alta definición que explora islas remotas, montañas, selvas, desiertos y ciudades desde el punto de vista de la fauna salvaje.',
    cast: 'David Attenborough',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMzY4NDBkMWYtYzdkYy00YzBjLWJmODctMWM4YjYzZTdjNWE5XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/1DYpBOVdb7Mzc9DgMCdIBTN1JEC.jpg',
    accentTone: 'emerald',
    trendingRank: 27,
    totalSeasons: 1
  },
  {
    imdbId: 'tt9253866',
    title: 'Nuestro Planeta',
    originalTitle: 'Our Planet',
    type: 'series',
    year: '2019–2023',
    imdbRating: '9.3',
    imdbVotes: '55.000 votos',
    contentRating: 'TV-PG',
    streamingService: 'Netflix',
    genres: ['Documental'],
    runtime: '50m / ep',
    synopsis:
      'Un recorrido cinematográfico por los hábitats naturales más espectaculares de la Tierra que muestra la extraordinaria belleza de la naturaleza y la urgencia de conservarla.',
    cast: 'David Attenborough, Salma Hayek',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BZDE1NzlkNWMtNzFiMC00ZTgxLTgyMmItOTU5OGI2NWQ4MDMxXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/p8EUX6MPSNLxVwqO3fCYTi896Ro.jpg',
    accentTone: 'teal',
    trendingRank: 28,
    totalSeasons: 2
  },
  {
    imdbId: 'tt8420184',
    title: 'El Último Baile',
    originalTitle: 'The Last Dance',
    type: 'series',
    year: '2020',
    imdbRating: '9.1',
    imdbVotes: '158.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Documental', 'Historia'],
    runtime: '50m / ep',
    synopsis:
      'Imágenes inéditas de la temporada 1997-98 narran el ascenso imparable de Michael Jordan y la dinastía de los Chicago Bulls en busca de su sexto campeonato de la NBA.',
    cast: 'Michael Jordan, Scottie Pippen, Dennis Rodman, Phil Jackson',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BOTQyYmQ1N2UtYjFkNS00NzgyLTk5YTUtYjExMDdjOTA3MGU2XkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/kY0h95L73t7a6ev6Rv0aHSCtN7y.jpg',
    accentTone: 'crimson',
    trendingRank: 29,
    totalSeasons: 1
  },
  {
    imdbId: 'tt7775622',
    title: 'Free Solo',
    originalTitle: 'Free Solo',
    type: 'movie',
    year: '2018',
    imdbRating: '8.1',
    imdbVotes: '115.000 votos',
    metascore: '83',
    contentRating: 'PG-13',
    streamingService: 'Disney+',
    genres: ['Documental', 'Aventura'],
    runtime: '1h 40m',
    synopsis:
      'Ganador del Óscar al Mejor Documental. Sigue al escalador Alex Honnold mientras se prepara para lograr su sueño más vertiginoso: escalar los 900 metros de El Capitán en Yosemite sin cuerdas ni protección.',
    director: 'Elizabeth Chai Vasarhelyi, Jimmy Chin',
    cast: 'Alex Honnold, Tommy Caldwell, Jimmy Chin',
    posterUrl: 'https://m.media-amazon.com/images/M/MV5BMjA2YTAxMzMtNzA2Mi00NTcyLTg4NzUtODIxYzFiYzdiNWNlXkEyXkFqcGc@._V1_UX600_.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/z2uuQasY4gQJ8VDAFki746JWeQJ.jpg',
    accentTone: 'amber',
    trendingRank: 30
  },
  // ANIME POPULAR ADICIONAL (COMPATIBLE CON EL SITIO + IMDB)
  {
    imdbId: 'tt1355642',
    title: 'Fullmetal Alchemist: Brotherhood',
    originalTitle: 'Fullmetal Alchemist: Brotherhood',
    type: 'series',
    year: '2009–2010',
    imdbRating: '9.1',
    imdbVotes: '215.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Prime Video',
    genres: ['Anime', 'Acción', 'Aventura', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Tras un intento fallido de alquimia prohibida para revivir a su madre, los hermanos Edward y Alphonse Elric emprenden un viaje épico en busca de la Piedra Filosofal para recuperar sus cuerpos.',
    cast: 'Romi Park, Rie Kugimiya, Vic Mignogna',
    posterUrl: 'https://images.metahub.space/poster/medium/tt1355642/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt1355642/img',
    trailerYoutubeId: 'RNwNA1M8A94',
    accentTone: 'crimson',
    trendingRank: 31,
    totalSeasons: 1
  },
  {
    imdbId: 'tt2098220',
    title: 'Hunter x Hunter',
    originalTitle: 'Hunter x Hunter',
    type: 'series',
    year: '2011–2014',
    imdbRating: '9.0',
    imdbVotes: '158.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Aventura', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Gon Freecss descubre que su padre es un legendario Cazador y decide presentarse al peligroso Examen de Cazador, formando una amistad inquebrantable con Killua, Kurapika y Leorio.',
    cast: 'Megumi Han, Mariya Ise, Miyuki Sawashiro',
    posterUrl: 'https://images.metahub.space/poster/medium/tt2098220/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt2098220/img',
    trailerYoutubeId: 'D-51-3Dpio0',
    accentTone: 'emerald',
    trendingRank: 32,
    totalSeasons: 6
  },
  {
    imdbId: 'tt22248376',
    title: 'Frieren: Más allá del final del viaje',
    originalTitle: "Frieren: Beyond Journey's End",
    type: 'series',
    year: '2023–',
    imdbRating: '8.9',
    imdbVotes: '62.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Anime', 'Aventura', 'Drama', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Tras derrotar al Rey Demonio junto a sus compañeros héroes, la maga elfa Frieren emprende un emotivo viaje para comprender a los humanos y el verdadero significado del tiempo.',
    cast: 'Atsumi Tanezaki, Kana Ichinose, Chiaki Kobayashi',
    posterUrl: 'https://images.metahub.space/poster/medium/tt22248376/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt22248376/img',
    trailerYoutubeId: '01WEqntM1NI',
    accentTone: 'teal',
    trendingRank: 33,
    totalSeasons: 1
  },
  {
    imdbId: 'tt10233448',
    title: 'Vinland Saga',
    originalTitle: 'Vinland Saga',
    type: 'series',
    year: '2019–2023',
    imdbRating: '8.9',
    imdbVotes: '94.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Aventura', 'Drama', 'Historia'],
    runtime: '24m / ep',
    synopsis:
      'El joven vikingo Thorfinn crece en los campos de batalla de Europa impulsado por la venganza, hasta descubrir el verdadero significado de ser un guerrero y el sueño de una tierra en paz llamada Vinland.',
    cast: 'Yuto Uemura, Naoya Uchida, Kensho Ono',
    posterUrl: 'https://images.metahub.space/poster/medium/tt10233448/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt10233448/img',
    trailerYoutubeId: 'H3fS-bZ4e2E',
    accentTone: 'amber',
    trendingRank: 34,
    totalSeasons: 2
  },
  {
    imdbId: 'tt0988824',
    title: 'Naruto: Shippuden',
    originalTitle: 'Naruto: Shippuden',
    type: 'series',
    year: '2007–2017',
    imdbRating: '8.7',
    imdbVotes: '185.000 votos',
    contentRating: 'TV-14',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Aventura', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Naruto Uzumaki regresa a la Aldea Oculta de la Hoja tras dos años de entrenamiento para enfrentarse a la temible organización Akatsuki y traer de vuelta a su amigo Sasuke.',
    cast: 'Junko Takeuchi, Noriaki Sugiyama, Chie Nakamura',
    posterUrl: 'https://images.metahub.space/poster/medium/tt0988824/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt0988824/img',
    trailerYoutubeId: '22R0j8UKRzY',
    accentTone: 'amber',
    trendingRank: 35,
    totalSeasons: 21
  },
  {
    imdbId: 'tt12343534',
    title: 'Jujutsu Kaisen',
    originalTitle: 'Jujutsu Kaisen',
    type: 'series',
    year: '2020–',
    imdbRating: '8.5',
    imdbVotes: '148.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Fantasía', 'Terror'],
    runtime: '24m / ep',
    synopsis:
      'Yuji Itadori ingiere un dedo maldito para salvar a sus amigos y se convierte en el recipiente de Ryomen Sukuna, entrando en la escuela de hechicería Jujutsu bajo la tutela de Satoru Gojo.',
    cast: 'Junya Enoki, Yuma Uchida, Yuichi Nakamura',
    posterUrl: 'https://images.metahub.space/poster/medium/tt12343534/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt12343534/img',
    trailerYoutubeId: 'VpO6APNqY1c',
    accentTone: 'indigo',
    trendingRank: 36,
    totalSeasons: 2
  },
  {
    imdbId: 'tt21209876',
    title: 'Solo Leveling',
    originalTitle: 'Solo Leveling',
    type: 'series',
    year: '2024–',
    imdbRating: '8.5',
    imdbVotes: '78.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Prime Video',
    genres: ['Anime', 'Acción', 'Aventura', 'Fantasía'],
    runtime: '24m / ep',
    synopsis:
      'Sung Jinwoo, el cazador más débil de rango E, sobrevive a una mazmorra doble mortal y despierta una habilidad única que le permite subir de nivel sin límites.',
    cast: 'Taito Ban, Reina Ueda, Genta Nakamura',
    posterUrl: 'https://images.metahub.space/poster/medium/tt21209876/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt21209876/img',
    trailerYoutubeId: 'HkIKAnwLZCw',
    accentTone: 'indigo',
    trendingRank: 37,
    totalSeasons: 2
  },
  {
    imdbId: 'tt5311514',
    title: 'Your Name (Kimi no na wa.)',
    originalTitle: 'Your Name.',
    type: 'movie',
    year: '2016',
    imdbRating: '8.4',
    imdbVotes: '345.000 votos',
    metascore: '81',
    contentRating: 'PG',
    streamingService: 'Prime Video',
    genres: ['Anime', 'Drama', 'Fantasía', 'Romance'],
    runtime: '1h 46m',
    synopsis:
      'Dos desconocidos —Taki en Tokio y Mitsuha en un pueblo rural— descubren que intercambian sus cuerpos misteriosamente mientras duermen, forjando un vínculo que desafía al tiempo.',
    director: 'Makoto Shinkai',
    cast: 'Ryunosuke Kamiki, Mone Kamishiraishi',
    posterUrl: 'https://images.metahub.space/poster/medium/tt5311514/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt5311514/img',
    trailerYoutubeId: 'TYku4P7MHdo',
    accentTone: 'teal',
    trendingRank: 38
  },
  {
    imdbId: 'tt13616990',
    title: 'Chainsaw Man',
    originalTitle: 'Chainsaw Man',
    type: 'series',
    year: '2022',
    imdbRating: '8.3',
    imdbVotes: '96.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Prime Video',
    genres: ['Anime', 'Acción', 'Fantasía', 'Terror'],
    runtime: '24m / ep',
    synopsis:
      'Tras ser traicionado y fusionarse con su demonio motosierra Pochita, Denji es reclutado por Seguridad Pública como cazador de demonios en un Japón brutal e impredecible.',
    cast: 'Kikunosuke Toya, Tomori Kusunoki, Shogo Sakata',
    posterUrl: 'https://images.metahub.space/poster/medium/tt13616990/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt13616990/img',
    trailerYoutubeId: 'j9sSzNmB5po',
    accentTone: 'crimson',
    trendingRank: 39,
    totalSeasons: 1
  },
  {
    imdbId: 'tt12590266',
    title: 'Cyberpunk: Edgerunners',
    originalTitle: 'Cyberpunk: Edgerunners',
    type: 'series',
    year: '2022',
    imdbRating: '8.3',
    imdbVotes: '92.000 votos',
    contentRating: 'TV-MA',
    streamingService: 'Netflix',
    genres: ['Anime', 'Acción', 'Ciencia Ficción', 'Crimen'],
    runtime: '24m / ep',
    synopsis:
      'En una Night City distópica obsesionada con las modificaciones corporales, un joven callejero arriesga todo para convertirse en mercenario edgerunner junto a la misteriosa netrunner Lucy.',
    cast: 'Kenichiro Ohashi, Aoi Yuki, Hiroki Touchi',
    posterUrl: 'https://images.metahub.space/poster/medium/tt12590266/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt12590266/img',
    trailerYoutubeId: 'JtqIas3bYhg',
    accentTone: 'amber',
    trendingRank: 40,
    totalSeasons: 1
  }
];

// Exact Official IMDb Genre Taxonomy (Spanish UI Label <-> Official IMDb English ID)
export const IMDB_OFFICIAL_GENRE_PAIRS: ReadonlyArray<{ es: string; en: string }> = [
  { es: 'Acción', en: 'Action' },
  { es: 'Aventura', en: 'Adventure' },
  { es: 'Animación', en: 'Animation' },
  { es: 'Biografía', en: 'Biography' },
  { es: 'Comedia', en: 'Comedy' },
  { es: 'Crimen', en: 'Crime' },
  { es: 'Documental', en: 'Documentary' },
  { es: 'Drama', en: 'Drama' },
  { es: 'Familiar', en: 'Family' },
  { es: 'Fantasía', en: 'Fantasy' },
  { es: 'Historia', en: 'History' },
  { es: 'Terror', en: 'Horror' },
  { es: 'Música', en: 'Music' },
  { es: 'Musical', en: 'Musical' },
  { es: 'Misterio', en: 'Mystery' },
  { es: 'Romance', en: 'Romance' },
  { es: 'Ciencia Ficción', en: 'Sci-Fi' },
  { es: 'Deportes', en: 'Sport' },
  { es: 'Thriller', en: 'Thriller' },
  { es: 'Bélico', en: 'War' },
  { es: 'Western', en: 'Western' }
];

export const IMDB_GENRE_ES_TO_EN: Record<string, string> = Object.fromEntries(
  IMDB_OFFICIAL_GENRE_PAIRS.map(pair => [pair.es, pair.en])
);

export const IMDB_GENRE_EN_TO_ES: Record<string, string> = {
  ...Object.fromEntries(IMDB_OFFICIAL_GENRE_PAIRS.map(pair => [pair.en, pair.es])),
  'Science Fiction': 'Ciencia Ficción',
  Anime: 'Animación'
};

export function normalizeImdbGenreLabel(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (IMDB_GENRE_ES_TO_EN[cleaned]) return cleaned;
  if (IMDB_GENRE_EN_TO_ES[cleaned]) return IMDB_GENRE_EN_TO_ES[cleaned];
  const lower = cleaned.toLowerCase();
  const match = IMDB_OFFICIAL_GENRE_PAIRS.find(
    p => p.es.toLowerCase() === lower || p.en.toLowerCase() === lower
  );
  if (match) return match.es;
  if (lower === 'anime') return 'Animación';
  if (lower === 'science fiction' || lower === 'ciencia ficcion') return 'Ciencia Ficción';
  if (lower === 'suspense' || lower === 'suspenso') return 'Thriller';
  if (lower === 'guerra' || lower === 'belico') return 'Bélico';
  if (lower === 'accion') return 'Acción';
  if (lower === 'animacion') return 'Animación';
  if (lower === 'biografia') return 'Biografía';
  if (lower === 'fantasia') return 'Fantasía';
  if (lower === 'musica') return 'Música';
  if (lower === 'familia') return 'Familiar';
  if (lower === 'sports' || lower === 'deporte') return 'Deportes';
  return cleaned;
}

export const ALL_GENRES = ['Todos', ...IMDB_OFFICIAL_GENRE_PAIRS.map(p => p.es)];

export function getReviewsForMedia(_item: MediaItem): ImdbUserReview[] {
  // Never invent fake placeholder reviews; real featured reviews are loaded live from IMDb
  return [];
}

export function extractImdbIdFromInput(input: string): string | null {
  const match = input.trim().match(/(tt\d{6,10})/i);
  return match ? match[1].toLowerCase() : null;
}

export function buildVidSrcEmbedUrl(params: {
  domain: string;
  imdbId: string;
  type: 'movie' | 'series';
  season?: number;
  episode?: number;
  adShieldLevel: 'firefox_native' | 'proxy' | 'strict';
  dsLang?: string;
  startAtSeconds?: number;
  autoNext?: boolean;
  autoplay?: boolean;
  subUrl?: string;
  subLabel?: string;
  subLang?: string;
}): string {
  const cleanDomain =
    params.domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '') || 'vidsrc.sh';

  const cleanImdb = params.imdbId.trim().toLowerCase();
  const s = params.season || 1;
  const e = params.episode || 1;

  let baseUrl = '';
  let usesQueryImdb = false;

  if (cleanDomain === 'vidsrc.cc') {
    baseUrl =
      params.type === 'series'
        ? `https://vidsrc.cc/v2/embed/tv/${cleanImdb}/${s}/${e}`
        : `https://vidsrc.cc/v2/embed/movie/${cleanImdb}`;
  } else if (cleanDomain === 'vidsrc.xyz' || cleanDomain === 'vidsrc.me') {
    usesQueryImdb = true;
    baseUrl =
      params.type === 'series'
        ? `https://${cleanDomain}/embed/tv?imdb=${cleanImdb}&season=${s}&episode=${e}`
        : `https://${cleanDomain}/embed/movie?imdb=${cleanImdb}`;
  } else {
    baseUrl =
      params.type === 'series'
        ? `https://${cleanDomain}/embed/tv/${cleanImdb}/${s}/${e}`
        : `https://${cleanDomain}/embed/movie/${cleanImdb}`;
  }

  // Official vidsrc.sh query parameters from https://vidsrc.sh/vidsrc/docs/
  const queryParams = new URLSearchParams();
  queryParams.set('ds_lang', params.dsLang || 'es,en');
  if (params.autoplay !== false) {
    queryParams.set('autoplay', '1');
  }

  if (params.startAtSeconds && params.startAtSeconds > 15) {
    queryParams.set('startAt', String(Math.floor(params.startAtSeconds)));
  }

  if (params.type === 'series' && params.autoNext !== false) {
    queryParams.set('autonext', '1');
  }

  if (params.subUrl) {
    queryParams.set('sub_url', params.subUrl);
    if (params.subLabel) {
      queryParams.set('sub_label', params.subLabel);
    }
    if (params.subLang) {
      queryParams.set('sub_lang', params.subLang);
    }
  }

  const qs = queryParams.toString();
  const rawUrl = qs ? `${baseUrl}${usesQueryImdb ? '&' : '?'}${qs}` : baseUrl;

  if (params.adShieldLevel === 'proxy') {
    return `/api/proxy/embed?url=${encodeURIComponent(rawUrl)}`;
  }

  return rawUrl;
}

export function formatSecondsToTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
