import { MediaItem } from './imdbCatalog';

export type SagaCategory =
  | 'Fantasía'
  | 'Ciencia Ficción'
  | 'Acción'
  | 'Superhéroes'
  | 'Animación'
  | 'Terror'
  | 'Clásicos'
  | 'Suspense';

export type SagaSortMode = 'imdb' | 'popular' | 'count';

export interface SagaMovieEntry {
  order: number;
  imdbId: string;
  title: string;
  year: string;
  imdbRating: string;
  type?: 'movie' | 'series';
  note?: string;
}

export interface SagaSubLevel {
  id: string;
  title: string;
  subtitle?: string;
  entries: SagaMovieEntry[];
}

export interface MovieSaga {
  id: string;
  title: string;
  category: SagaCategory;
  description: string;
  coverImdbId: string;
  genres: string[];
  popularityRank: number;
  isCustom?: boolean;
  subLevels: SagaSubLevel[];
}

export const SAGA_CATEGORIES: Array<'Todas' | SagaCategory> = [
  'Todas',
  'Clásicos',
  'Fantasía',
  'Ciencia Ficción',
  'Superhéroes',
  'Acción',
  'Animación',
  'Suspense',
  'Terror'
];

const RAW_MOVIE_SAGAS: MovieSaga[] = [
  {
    id: 'the-godfather',
    title: 'El Padrino (The Godfather)',
    category: 'Clásicos',
    description: 'La trilogía definitiva del cine de gánsteres dirigida por Francis Ford Coppola y coronada en la cima de IMDb.',
    coverImdbId: 'tt0068646',
    genres: ['Crimen', 'Drama'],
    popularityRank: 11,
    subLevels: [
      {
        id: 'godfather-trilogy',
        title: 'Trilogía Corleone',
        subtitle: 'Vito y Michael Corleone',
        entries: [
          { order: 1, imdbId: 'tt0068646', title: 'El Padrino', year: '1972', imdbRating: '9.2' },
          { order: 2, imdbId: 'tt0071562', title: 'El Padrino: Parte II', year: '1974', imdbRating: '9.0' },
          { order: 3, imdbId: 'tt0099674', title: 'El Padrino: Parte III', year: '1990', imdbRating: '7.6' }
        ]
      }
    ]
  },
  {
    id: 'dollars-trilogy',
    title: 'Trilogía del Dólar (El Hombre sin Nombre)',
    category: 'Clásicos',
    description: 'La obra maestra del Spaghetti Western de Sergio Leone con Clint Eastwood y música de Ennio Morricone.',
    coverImdbId: 'tt0060196',
    genres: ['Western', 'Aventura', 'Acción'],
    popularityRank: 26,
    subLevels: [
      {
        id: 'dollars-core',
        title: 'Trilogía Sergio Leone (1964–1966)',
        subtitle: 'El icónico trío western mejor valorado de IMDb',
        entries: [
          { order: 1, imdbId: 'tt0058461', title: 'Por un Puñado de Dólares', year: '1964', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt0059578', title: 'La Muerte Tenía un Precio', year: '1965', imdbRating: '8.2' },
          { order: 3, imdbId: 'tt0060196', title: 'El Bueno, el Malo y el Feo', year: '1966', imdbRating: '8.8' }
        ]
      }
    ]
  },
  {
    id: 'lord-of-the-rings',
    title: 'El Señor de los Anillos y La Tierra Media',
    category: 'Fantasía',
    description: 'La epopeya de J.R.R. Tolkien en orden completo: trilogía principal, precuelas de El Hobbit y producciones del universo.',
    coverImdbId: 'tt0120737',
    genres: ['Fantasía', 'Aventura', 'Acción'],
    popularityRank: 4,
    subLevels: [
      {
        id: 'lotr-trilogy',
        title: 'Trilogía El Señor de los Anillos',
        subtitle: 'La Guerra del Anillo · Peter Jackson',
        entries: [
          { order: 1, imdbId: 'tt0120737', title: 'La Comunidad del Anillo', year: '2001', imdbRating: '8.9' },
          { order: 2, imdbId: 'tt0167261', title: 'Las Dos Torres', year: '2002', imdbRating: '8.8' },
          { order: 3, imdbId: 'tt0167260', title: 'El Retorno del Rey', year: '2003', imdbRating: '9.0' }
        ]
      },
      {
        id: 'hobbit-trilogy',
        title: 'Trilogía El Hobbit (Precuelas)',
        subtitle: 'El viaje de Bilbo Bolsón a Erebor',
        entries: [
          { order: 1, imdbId: 'tt0903624', title: 'El Hobbit: Un Viaje Inesperado', year: '2012', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt1170358', title: 'El Hobbit: La Desolación de Smaug', year: '2013', imdbRating: '7.8' },
          { order: 3, imdbId: 'tt2310332', title: 'El Hobbit: La Batalla de los Cinco Ejércitos', year: '2014', imdbRating: '7.4' }
        ]
      },
      {
        id: 'lotr-expanded',
        title: 'Series y Animación de la Tierra Media',
        subtitle: 'Segunda Edad y Guerras de Rohan',
        entries: [
          { order: 1, imdbId: 'tt7631058', title: 'Los Anillos de Poder', year: '2022', imdbRating: '6.9', type: 'series', note: 'Serie' },
          { order: 2, imdbId: 'tt14824600', title: 'La Guerra de los Rohirrim', year: '2024', imdbRating: '6.5', note: 'Animación' }
        ]
      }
    ]
  },
  {
    id: 'kill-bill',
    title: 'Kill Bill (Volúmenes 1 y 2)',
    category: 'Acción',
    description: 'La obra de venganza y artes marciales de Quentin Tarantino dividida en sus dos volúmenes imprescindibles.',
    coverImdbId: 'tt0266697',
    genres: ['Acción', 'Crimen', 'Thriller'],
    popularityRank: 27,
    subLevels: [
      {
        id: 'kill-bill-vols',
        title: 'Duología de La Novia',
        subtitle: 'Beatrix Kiddo vs. Escuadrón Asesino Víbora Letal',
        entries: [
          { order: 1, imdbId: 'tt0266697', title: 'Kill Bill: Volumen 1', year: '2003', imdbRating: '8.2' },
          { order: 2, imdbId: 'tt0378194', title: 'Kill Bill: Volumen 2', year: '2004', imdbRating: '8.0' }
        ]
      }
    ]
  },
  {
    id: 'before-trilogy',
    title: 'Trilogía Antes del Amanecer (Before)',
    category: 'Clásicos',
    description: 'Uno de los romances mejor puntuados en la historia de IMDb: Jesse y Céline a lo largo de 18 años en Europa.',
    coverImdbId: 'tt0112471',
    genres: ['Romance', 'Drama'],
    popularityRank: 38,
    subLevels: [
      {
        id: 'before-core',
        title: 'Trilogía Richard Linklater (1995–2013)',
        subtitle: 'Viena, París y Grecia',
        entries: [
          { order: 1, imdbId: 'tt0112471', title: 'Antes del Amanecer', year: '1995', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt0381681', title: 'Antes del Atardecer', year: '2004', imdbRating: '8.1' },
          { order: 3, imdbId: 'tt2209418', title: 'Antes de la Medianoche', year: '2013', imdbRating: '7.9' }
        ]
      }
    ]
  },
  {
    id: 'blade-runner',
    title: 'Blade Runner',
    category: 'Ciencia Ficción',
    description: 'El pilar absoluto del cine cyberpunk neo-noir dirigido por Ridley Scott y Denis Villeneuve.',
    coverImdbId: 'tt0083658',
    genres: ['Ciencia Ficción', 'Thriller', 'Drama'],
    popularityRank: 25,
    subLevels: [
      {
        id: 'bladerunner-main',
        title: 'Duología Blade Runner',
        subtitle: 'Los Ángeles 2019 y 2049',
        entries: [
          { order: 1, imdbId: 'tt0083658', title: 'Blade Runner', year: '1982', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt1856101', title: 'Blade Runner 2049', year: '2017', imdbRating: '8.0' }
        ]
      }
    ]
  },
  {
    id: 'batman',
    title: 'Batman y el Universo Gotham',
    category: 'Superhéroes',
    description: 'Desde la trilogía legendaria de Christopher Nolan hasta The Batman, El Pingüino, Joker y los clásicos de Tim Burton.',
    coverImdbId: 'tt0468569',
    genres: ['Acción', 'Crimen', 'Drama'],
    popularityRank: 6,
    subLevels: [
      {
        id: 'batman-nolan',
        title: 'Trilogía El Caballero Oscuro (Christopher Nolan)',
        subtitle: 'Christian Bale como Bruce Wayne',
        entries: [
          { order: 1, imdbId: 'tt0372784', title: 'Batman Begins', year: '2005', imdbRating: '8.2' },
          { order: 2, imdbId: 'tt0468569', title: 'El Caballero Oscuro', year: '2008', imdbRating: '9.0' },
          { order: 3, imdbId: 'tt1345836', title: 'El Caballero Oscuro: La Leyenda Renace', year: '2012', imdbRating: '8.4' }
        ]
      },
      {
        id: 'batman-modern',
        title: 'Nueva Era Gotham (Reeves y Joker)',
        subtitle: 'Enfoque noir y detectivesco',
        entries: [
          { order: 1, imdbId: 'tt1877830', title: 'The Batman', year: '2022', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt15435876', title: 'El Pingüino', year: '2024', imdbRating: '8.7', type: 'series', note: 'Serie' },
          { order: 3, imdbId: 'tt7286456', title: 'Joker', year: '2019', imdbRating: '8.4' }
        ]
      },
      {
        id: 'batman-classic',
        title: 'Clásicos de Tim Burton',
        subtitle: 'Michael Keaton en Gotham',
        entries: [
          { order: 1, imdbId: 'tt0096895', title: 'Batman', year: '1989', imdbRating: '7.5' },
          { order: 2, imdbId: 'tt0103776', title: 'Batman Vuelve', year: '1992', imdbRating: '7.1' }
        ]
      }
    ]
  },
  {
    id: 'back-to-the-future',
    title: 'Volver al Futuro (Back to the Future)',
    category: 'Clásicos',
    description: 'La trilogía perfecta de viajes en el tiempo de Marty McFly y el Doc Emmett Brown.',
    coverImdbId: 'tt0088763',
    genres: ['Ciencia Ficción', 'Aventura', 'Comedia'],
    popularityRank: 13,
    subLevels: [
      {
        id: 'bttf-trilogy',
        title: 'Trilogía Completa (1985–1990)',
        subtitle: '1955, 2015 y 1885 en el DeLorean',
        entries: [
          { order: 1, imdbId: 'tt0088763', title: 'Volver al Futuro', year: '1985', imdbRating: '8.5' },
          { order: 2, imdbId: 'tt0096874', title: 'Volver al Futuro II', year: '1989', imdbRating: '7.8' },
          { order: 3, imdbId: 'tt0099088', title: 'Volver al Futuro III', year: '1990', imdbRating: '7.4' }
        ]
      }
    ]
  },
  {
    id: 'how-to-train-your-dragon',
    title: 'Cómo Entrenar a tu Dragón',
    category: 'Animación',
    description: 'Una de las trilogías animadas más consistentes y emocionales de DreamWorks con Hipo y Chimuelo.',
    coverImdbId: 'tt0892769',
    genres: ['Animación', 'Aventura', 'Fantasía', 'Familiar'],
    popularityRank: 24,
    subLevels: [
      {
        id: 'httyd-trilogy',
        title: 'Trilogía Isla de Berk',
        subtitle: 'Hipo y Chimuelo (2010–2019)',
        entries: [
          { order: 1, imdbId: 'tt0892769', title: 'Cómo Entrenar a tu Dragón', year: '2010', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt1646971', title: 'Cómo Entrenar a tu Dragón 2', year: '2014', imdbRating: '7.8' },
          { order: 3, imdbId: 'tt2386490', title: 'Cómo Entrenar a tu Dragón: El Mundo Oculto', year: '2019', imdbRating: '7.4' }
        ]
      }
    ]
  },
  {
    id: 'mcu-avengers',
    title: 'Universo Marvel (MCU) — Vengadores y Multiverso',
    category: 'Superhéroes',
    description: 'La franquicia más taquillera de la historia del cine organizada por Orígenes, Tetralogía Vengadores y Saga del Multiverso.',
    coverImdbId: 'tt4154796',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    popularityRank: 1,
    subLevels: [
      {
        id: 'mcu-origins',
        title: 'Orígenes Esenciales (Fases 1–3)',
        subtitle: 'Iron Man, Capitán América y Guardianes',
        entries: [
          { order: 1, imdbId: 'tt0371746', title: 'Iron Man', year: '2008', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt0458339', title: 'Capitán América: El Primer Vengador', year: '2011', imdbRating: '6.9' },
          { order: 3, imdbId: 'tt1843866', title: 'Capitán América y el Soldado del Invierno', year: '2014', imdbRating: '7.7' },
          { order: 4, imdbId: 'tt2015381', title: 'Guardianes de la Galaxia', year: '2014', imdbRating: '8.0' },
          { order: 5, imdbId: 'tt3498820', title: 'Capitán América: Civil War', year: '2016', imdbRating: '7.8' },
          { order: 6, imdbId: 'tt3501632', title: 'Thor: Ragnarok', year: '2017', imdbRating: '7.9' }
        ]
      },
      {
        id: 'mcu-avengers-core',
        title: 'Tetralogía Los Vengadores',
        subtitle: 'La Saga del Infinito completa',
        entries: [
          { order: 1, imdbId: 'tt0848228', title: 'Los Vengadores', year: '2012', imdbRating: '8.0' },
          { order: 2, imdbId: 'tt2395427', title: 'Vengadores: La Era de Ultrón', year: '2015', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt4154756', title: 'Vengadores: Infinity War', year: '2018', imdbRating: '8.4' },
          { order: 4, imdbId: 'tt4154796', title: 'Vengadores: Endgame', year: '2019', imdbRating: '8.4' }
        ]
      },
      {
        id: 'mcu-multiverse',
        title: 'Spider-Man MCU y Saga del Multiverso',
        subtitle: 'La nueva era Marvel',
        entries: [
          { order: 1, imdbId: 'tt2250912', title: 'Spider-Man: Homecoming', year: '2017', imdbRating: '7.4' },
          { order: 2, imdbId: 'tt6320628', title: 'Spider-Man: Lejos de Casa', year: '2019', imdbRating: '7.4' },
          { order: 3, imdbId: 'tt10872600', title: 'Spider-Man: Sin Camino a Casa', year: '2021', imdbRating: '8.2' },
          { order: 4, imdbId: 'tt6791350', title: 'Guardianes de la Galaxia Vol. 3', year: '2023', imdbRating: '7.9' },
          { order: 5, imdbId: 'tt6263850', title: 'Deadpool y Wolverine', year: '2024', imdbRating: '7.6' }
        ]
      }
    ]
  },
  {
    id: 'avatar-pandora',
    title: 'Avatar — Crónicas de Pandora',
    category: 'Ciencia Ficción',
    description: 'El fenómeno visual de James Cameron en el planeta Pandora.',
    coverImdbId: 'tt0499549',
    genres: ['Ciencia Ficción', 'Aventura', 'Acción'],
    popularityRank: 12,
    subLevels: [
      {
        id: 'avatar-core',
        title: 'Saga Pandora',
        subtitle: 'Jake Sully y Neytiri',
        entries: [
          { order: 1, imdbId: 'tt0499549', title: 'Avatar', year: '2009', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt1630029', title: 'Avatar: El Camino del Agua', year: '2022', imdbRating: '7.5' }
        ]
      }
    ]
  },
  {
    id: 'hannibal-lecter',
    title: 'Hannibal Lecter',
    category: 'Suspense',
    description: 'El universo de thriller psicológico de Thomas Harris liderado por El Silencio de los Inocentes.',
    coverImdbId: 'tt0102926',
    genres: ['Thriller', 'Crimen', 'Drama'],
    popularityRank: 29,
    subLevels: [
      {
        id: 'hannibal-films',
        title: 'Trilogía Anthony Hopkins',
        subtitle: 'Clarice Starling y Will Graham',
        entries: [
          { order: 1, imdbId: 'tt0102926', title: 'El Silencio de los Inocentes', year: '1991', imdbRating: '8.6' },
          { order: 2, imdbId: 'tt0212985', title: 'Hannibal', year: '2001', imdbRating: '6.8' },
          { order: 3, imdbId: 'tt0289765', title: 'Dragón Rojo', year: '2002', imdbRating: '7.2' }
        ]
      },
      {
        id: 'hannibal-series',
        title: 'Serie de Culto',
        subtitle: 'Mads Mikkelsen como el Dr. Lecter',
        entries: [
          { order: 1, imdbId: 'tt2243973', title: 'Hannibal (Serie TV)', year: '2013', imdbRating: '8.5', type: 'series', note: 'Serie' }
        ]
      }
    ]
  },
  {
    id: 'cornetto-trilogy',
    title: 'Trilogía del Cornetto (Edgar Wright)',
    category: 'Clásicos',
    description: 'La trilogía británica de comedia, zombies, policía y ciencia ficción con Simon Pegg y Nick Frost.',
    coverImdbId: 'tt0365748',
    genres: ['Comedia', 'Acción', 'Ciencia Ficción'],
    popularityRank: 44,
    subLevels: [
      {
        id: 'cornetto-core',
        title: 'Trilogía Tres Sabores Cornetto',
        subtitle: '2004–2013',
        entries: [
          { order: 1, imdbId: 'tt0365748', title: 'Shaun of the Dead (Muertos de Risa)', year: '2004', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt0425112', title: 'Hot Fuzz (Arma Fatal)', year: '2007', imdbRating: '7.8' },
          { order: 3, imdbId: 'tt1213663', title: 'Bienvenidos al Fin del Mundo', year: '2013', imdbRating: '6.9' }
        ]
      }
    ]
  },
  {
    id: 'star-wars',
    title: 'Star Wars — Saga Skywalker y Universo',
    category: 'Ciencia Ficción',
    description: 'Toda la galaxia muy, muy lejana organizada por eras: Precuelas, Trilogía Original, Secuelas, Antologías y Series live-action.',
    coverImdbId: 'tt0076759',
    genres: ['Ciencia Ficción', 'Aventura', 'Acción'],
    popularityRank: 2,
    subLevels: [
      {
        id: 'sw-prequels',
        title: 'Trilogía de Precuelas (Episodios I–III)',
        subtitle: 'El ascenso de Anakin Skywalker y la caída de la República',
        entries: [
          { order: 1, imdbId: 'tt0120915', title: 'Episodio I: La Amenaza Fantasma', year: '1999', imdbRating: '6.5' },
          { order: 2, imdbId: 'tt0121765', title: 'Episodio II: El Ataque de los Clones', year: '2002', imdbRating: '6.6' },
          { order: 3, imdbId: 'tt0121766', title: 'Episodio III: La Venganza de los Sith', year: '2005', imdbRating: '7.6' }
        ]
      },
      {
        id: 'sw-original',
        title: 'Trilogía Original (Episodios IV–VI)',
        subtitle: 'La Rebelión contra el Imperio Galáctico',
        entries: [
          { order: 4, imdbId: 'tt0076759', title: 'Episodio IV: Una Nueva Esperanza', year: '1977', imdbRating: '8.6' },
          { order: 5, imdbId: 'tt0080684', title: 'Episodio V: El Imperio Contraataca', year: '1980', imdbRating: '8.7' },
          { order: 6, imdbId: 'tt0086190', title: 'Episodio VI: El Retorno del Jedi', year: '1983', imdbRating: '8.3' }
        ]
      },
      {
        id: 'sw-sequels',
        title: 'Trilogía de Secuelas (Episodios VII–IX)',
        subtitle: 'La Primera Orden y la nueva generación Jedi',
        entries: [
          { order: 7, imdbId: 'tt2488496', title: 'Episodio VII: El Despertar de la Fuerza', year: '2015', imdbRating: '7.8' },
          { order: 8, imdbId: 'tt2527336', title: 'Episodio VIII: Los Últimos Jedi', year: '2017', imdbRating: '6.9' },
          { order: 9, imdbId: 'tt2527338', title: 'Episodio IX: El Ascenso de Skywalker', year: '2019', imdbRating: '6.4' }
        ]
      },
      {
        id: 'sw-stories-series',
        title: 'Antologías y Series del Universo',
        subtitle: 'Historias paralelas imprescindibles',
        entries: [
          { order: 1, imdbId: 'tt3748528', title: 'Rogue One: Una Historia de Star Wars', year: '2016', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt3778644', title: 'Han Solo: Una Historia de Star Wars', year: '2018', imdbRating: '6.9' },
          { order: 3, imdbId: 'tt8111088', title: 'The Mandalorian', year: '2019', imdbRating: '8.6', type: 'series', note: 'Serie' },
          { order: 4, imdbId: 'tt9253284', title: 'Andor', year: '2022', imdbRating: '8.4', type: 'series', note: 'Serie' },
          { order: 5, imdbId: 'tt8466564', title: 'Obi-Wan Kenobi', year: '2022', imdbRating: '7.1', type: 'series', note: 'Serie' },
          { order: 6, imdbId: 'tt13622776', title: 'Ahsoka', year: '2023', imdbRating: '7.5', type: 'series', note: 'Serie' }
        ]
      }
    ]
  },
  {
    id: 'dune',
    title: 'Dune — Crónicas de Arrakis',
    category: 'Ciencia Ficción',
    description: 'La epopeya espacial de Frank Herbert dirigida por Denis Villeneuve, más su serie precuela y el clásico de 1984.',
    coverImdbId: 'tt15239678',
    genres: ['Ciencia Ficción', 'Aventura', 'Drama'],
    popularityRank: 15,
    subLevels: [
      {
        id: 'dune-villeneuve',
        title: 'Saga Denis Villeneuve',
        subtitle: 'El ascenso de Paul Atreides',
        entries: [
          { order: 1, imdbId: 'tt1160419', title: 'Dune: Parte Uno', year: '2021', imdbRating: '8.0' },
          { order: 2, imdbId: 'tt15239678', title: 'Dune: Parte Dos', year: '2024', imdbRating: '8.5' }
        ]
      },
      {
        id: 'dune-expanded',
        title: 'Serie Precuela y Clásico',
        subtitle: 'Bene Gesserit y versión de David Lynch',
        entries: [
          { order: 1, imdbId: 'tt10466872', title: 'Dune: La Profecía', year: '2024', imdbRating: '7.4', type: 'series', note: 'Serie' },
          { order: 2, imdbId: 'tt0087182', title: 'Dune (Clásico 1984)', year: '1984', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'knives-out',
    title: 'Knives Out — Misterios de Benoit Blanc',
    category: 'Suspense',
    description: 'Los casos detectivescos de Daniel Craig escritos y dirigidos por Rian Johnson.',
    coverImdbId: 'tt8946378',
    genres: ['Misterio', 'Comedia', 'Crimen'],
    popularityRank: 33,
    subLevels: [
      {
        id: 'blanc-cases',
        title: 'Casos del Detective Benoit Blanc',
        subtitle: 'Whodunit moderno',
        entries: [
          { order: 1, imdbId: 'tt8946378', title: 'Entre Navajas y Secretos (Knives Out)', year: '2019', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt11564570', title: 'Glass Onion: Un Misterio de Knives Out', year: '2022', imdbRating: '7.1' }
        ]
      }
    ]
  },
  {
    id: 'sherlock-holmes',
    title: 'Sherlock Holmes (Guy Ritchie)',
    category: 'Suspense',
    description: 'Robert Downey Jr. y Jude Law en el Londres victoriano lleno de acción y deducción.',
    coverImdbId: 'tt0988045',
    genres: ['Misterio', 'Acción', 'Aventura'],
    popularityRank: 36,
    subLevels: [
      {
        id: 'holmes-ritchie',
        title: 'Duología Guy Ritchie',
        subtitle: 'Holmes y el Dr. Watson',
        entries: [
          { order: 1, imdbId: 'tt0988045', title: 'Sherlock Holmes', year: '2009', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt1515091', title: 'Sherlock Holmes: Juego de Sombras', year: '2011', imdbRating: '7.4' }
        ]
      }
    ]
  },
  {
    id: 'pixar-sagas',
    title: 'Toy Story y Grandes Sagas Pixar',
    category: 'Animación',
    description: 'Las franquicias animadas más queridas de Pixar para disfrutar en familia: Toy Story, Los Increíbles y Cars.',
    coverImdbId: 'tt0114709',
    genres: ['Animación', 'Familiar', 'Comedia', 'Aventura'],
    popularityRank: 10,
    subLevels: [
      {
        id: 'pixar-toystory',
        title: 'Saga Toy Story (1–4)',
        subtitle: 'Woody y Buzz Lightyear',
        entries: [
          { order: 1, imdbId: 'tt0114709', title: 'Toy Story', year: '1995', imdbRating: '8.3' },
          { order: 2, imdbId: 'tt0120363', title: 'Toy Story 2', year: '1999', imdbRating: '7.9' },
          { order: 3, imdbId: 'tt0435761', title: 'Toy Story 3', year: '2010', imdbRating: '8.3' },
          { order: 4, imdbId: 'tt1979376', title: 'Toy Story 4', year: '2019', imdbRating: '7.6' }
        ]
      },
      {
        id: 'pixar-incredibles',
        title: 'Saga Los Increíbles',
        subtitle: 'La familia Parr',
        entries: [
          { order: 1, imdbId: 'tt0317705', title: 'Los Increíbles', year: '2004', imdbRating: '8.0' },
          { order: 2, imdbId: 'tt3606756', title: 'Los Increíbles 2', year: '2018', imdbRating: '7.5' }
        ]
      },
      {
        id: 'pixar-cars',
        title: 'Trilogía Cars',
        subtitle: 'Rayo McQueen',
        entries: [
          { order: 1, imdbId: 'tt0317219', title: 'Cars', year: '2006', imdbRating: '7.2' },
          { order: 2, imdbId: 'tt1216475', title: 'Cars 2', year: '2011', imdbRating: '6.2' },
          { order: 3, imdbId: 'tt3606752', title: 'Cars 3', year: '2017', imdbRating: '6.7' }
        ]
      }
    ]
  },
  {
    id: 'planet-of-the-apes',
    title: 'El Planeta de los Simios',
    category: 'Ciencia Ficción',
    description: 'La aclamada saga moderna de César, la nueva era del Reino y la obra maestra original de 1968.',
    coverImdbId: 'tt2103281',
    genres: ['Ciencia Ficción', 'Acción', 'Drama'],
    popularityRank: 20,
    subLevels: [
      {
        id: 'apes-modern',
        title: 'Saga Moderna (César y El Reino)',
        subtitle: '4 películas en orden cronológico',
        entries: [
          { order: 1, imdbId: 'tt1318514', title: 'El Origen del Planeta de los Simios', year: '2011', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt2103281', title: 'El Amanecer del Planeta de los Simios', year: '2014', imdbRating: '7.6' },
          { order: 3, imdbId: 'tt3450958', title: 'La Guerra del Planeta de los Simios', year: '2017', imdbRating: '7.4' },
          { order: 4, imdbId: 'tt11389872', title: 'El Reino del Planeta de los Simios', year: '2024', imdbRating: '6.9' }
        ]
      },
      {
        id: 'apes-original',
        title: 'Clásico Fundacional',
        subtitle: 'Charlton Heston · 1968',
        entries: [
          { order: 1, imdbId: 'tt0063442', title: 'El Planeta de los Simios (1968)', year: '1968', imdbRating: '8.0' }
        ]
      }
    ]
  },
  {
    id: 'john-wick',
    title: 'John Wick y El Continental',
    category: 'Acción',
    description: 'La tetralogía de acción protagonizada por Keanu Reeves y la miniserie precuela del hotel de asesinos.',
    coverImdbId: 'tt2911666',
    genres: ['Acción', 'Thriller', 'Crimen'],
    popularityRank: 14,
    subLevels: [
      {
        id: 'jw-main',
        title: 'Tetralogía John Wick',
        subtitle: 'Capítulos 1 al 4',
        entries: [
          { order: 1, imdbId: 'tt2911666', title: 'John Wick (Otro Día para Matar)', year: '2014', imdbRating: '7.4' },
          { order: 2, imdbId: 'tt4425200', title: 'John Wick: Pacto de Sangre', year: '2017', imdbRating: '7.4' },
          { order: 3, imdbId: 'tt6146586', title: 'John Wick: Capítulo 3 — Parabellum', year: '2019', imdbRating: '7.4' },
          { order: 4, imdbId: 'tt10366206', title: 'John Wick 4', year: '2023', imdbRating: '7.7' }
        ]
      },
      {
        id: 'jw-spinoffs',
        title: 'Universo Expandido',
        subtitle: 'Orígenes del Hotel Continental',
        entries: [
          { order: 1, imdbId: 'tt6486762', title: 'The Continental: Del Universo de John Wick', year: '2023', imdbRating: '7.2', type: 'series', note: 'Serie' }
        ]
      }
    ]
  },
  {
    id: 'harry-potter',
    title: 'Harry Potter y el Mundo Mágico',
    category: 'Fantasía',
    description: 'Los 8 años en Hogwarts y las precuelas de Animales Fantásticos en orden cronológico.',
    coverImdbId: 'tt0241527',
    genres: ['Fantasía', 'Aventura', 'Familiar'],
    popularityRank: 3,
    subLevels: [
      {
        id: 'hp-early',
        title: 'Años 1 al 4 en Hogwarts',
        subtitle: 'El descubrimiento de la magia y el Torneo de los Tres Magos',
        entries: [
          { order: 1, imdbId: 'tt0241527', title: 'Harry Potter y la Piedra Filosofal', year: '2001', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt0295297', title: 'Harry Potter y la Cámara Secreta', year: '2002', imdbRating: '7.4' },
          { order: 3, imdbId: 'tt0304141', title: 'Harry Potter y el Prisionero de Azkaban', year: '2004', imdbRating: '7.9' },
          { order: 4, imdbId: 'tt0330373', title: 'Harry Potter y el Cáliz de Fuego', year: '2005', imdbRating: '7.7' }
        ]
      },
      {
        id: 'hp-war',
        title: 'Años 5 al 8 — La Batalla contra Voldemort',
        subtitle: 'El clímax de la saga Hogwarts',
        entries: [
          { order: 5, imdbId: 'tt0373889', title: 'Harry Potter y la Orden del Fénix', year: '2007', imdbRating: '7.5' },
          { order: 6, imdbId: 'tt0417741', title: 'Harry Potter y el Misterio del Príncipe', year: '2009', imdbRating: '7.6' },
          { order: 7, imdbId: 'tt0926084', title: 'Harry Potter y las Reliquias de la Muerte: Parte 1', year: '2010', imdbRating: '7.7' },
          { order: 8, imdbId: 'tt1201607', title: 'Harry Potter y las Reliquias de la Muerte: Parte 2', year: '2011', imdbRating: '8.1' }
        ]
      },
      {
        id: 'hp-fantastic-beasts',
        title: 'Trilogía Animales Fantásticos (Precuelas)',
        subtitle: 'Newt Scamander y el joven Dumbledore',
        entries: [
          { order: 1, imdbId: 'tt3183660', title: 'Animales Fantásticos y Dónde Encontrarlos', year: '2016', imdbRating: '7.2' },
          { order: 2, imdbId: 'tt4123430', title: 'Animales Fantásticos: Los Crímenes de Grindelwald', year: '2018', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt4123432', title: 'Animales Fantásticos: Los Secretos de Dumbledore', year: '2022', imdbRating: '6.2' }
        ]
      }
    ]
  },
  {
    id: 'spider-verse',
    title: 'Spider-Man: Clásicos y Spider-Verse',
    category: 'Superhéroes',
    description: 'La trilogía original de Sam Raimi, Amazing Spider-Man y las aclamadas películas animadas del Spider-Verse.',
    coverImdbId: 'tt4633694',
    genres: ['Acción', 'Aventura', 'Animación'],
    popularityRank: 5,
    subLevels: [
      {
        id: 'spidey-verse',
        title: 'Saga Animada Spider-Verse (Miles Morales)',
        subtitle: 'Multiverso animado premiado en IMDb',
        entries: [
          { order: 1, imdbId: 'tt4633694', title: 'Spider-Man: Un Nuevo Universo', year: '2018', imdbRating: '8.4' },
          { order: 2, imdbId: 'tt9362722', title: 'Spider-Man: Cruzando el Multiverso', year: '2023', imdbRating: '8.5' }
        ]
      },
      {
        id: 'spidey-raimi',
        title: 'Trilogía Sam Raimi (Tobey Maguire)',
        subtitle: '2002–2007',
        entries: [
          { order: 1, imdbId: 'tt0145487', title: 'Spider-Man', year: '2002', imdbRating: '7.4' },
          { order: 2, imdbId: 'tt0316654', title: 'Spider-Man 2', year: '2004', imdbRating: '7.5' },
          { order: 3, imdbId: 'tt0413300', title: 'Spider-Man 3', year: '2007', imdbRating: '6.3' }
        ]
      },
      {
        id: 'spidey-amazing',
        title: 'The Amazing Spider-Man (Andrew Garfield)',
        subtitle: 'Duología 2012–2014',
        entries: [
          { order: 1, imdbId: 'tt0948470', title: 'The Amazing Spider-Man', year: '2012', imdbRating: '6.9' },
          { order: 2, imdbId: 'tt1872181', title: 'The Amazing Spider-Man 2', year: '2014', imdbRating: '6.6' }
        ]
      }
    ]
  },
  {
    id: 'indiana-jones',
    title: 'Indiana Jones',
    category: 'Clásicos',
    description: 'Las cinco expediciones arqueológicas del profesor Henry Jones Jr.',
    coverImdbId: 'tt0082971',
    genres: ['Aventura', 'Acción'],
    popularityRank: 17,
    subLevels: [
      {
        id: 'indy-classic',
        title: 'Trilogía Clásica (Años 80)',
        subtitle: 'Steven Spielberg y George Lucas',
        entries: [
          { order: 1, imdbId: 'tt0082971', title: 'En Busca del Arca Perdida', year: '1981', imdbRating: '8.4' },
          { order: 2, imdbId: 'tt0087469', title: 'Indiana Jones y el Templo Maldito', year: '1984', imdbRating: '7.5' },
          { order: 3, imdbId: 'tt0097576', title: 'Indiana Jones y la Última Cruzada', year: '1989', imdbRating: '8.2' }
        ]
      },
      {
        id: 'indy-returns',
        title: 'Últimas Expediciones',
        subtitle: 'Entregas 4 y 5',
        entries: [
          { order: 4, imdbId: 'tt0367882', title: 'El Reino de la Calavera de Cristal', year: '2008', imdbRating: '6.2' },
          { order: 5, imdbId: 'tt1462764', title: 'El Dial del Destino', year: '2023', imdbRating: '6.5' }
        ]
      }
    ]
  },
  {
    id: 'jason-bourne',
    title: 'Jason Bourne',
    category: 'Acción',
    description: 'La saga de espionaje realista protagonizada por Matt Damon en busca de su identidad.',
    coverImdbId: 'tt0440963',
    genres: ['Acción', 'Thriller', 'Misterio'],
    popularityRank: 23,
    subLevels: [
      {
        id: 'bourne-trilogy',
        title: 'Trilogía Original de Bourne',
        subtitle: 'Identidad, Supremacía y Ultimátum',
        entries: [
          { order: 1, imdbId: 'tt0258463', title: 'Identidad Desconocida', year: '2002', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt0372183', title: 'La Supremacía de Bourne', year: '2004', imdbRating: '7.7' },
          { order: 3, imdbId: 'tt0440963', title: 'Bourne: El Ultimátum', year: '2007', imdbRating: '8.0' }
        ]
      },
      {
        id: 'bourne-later',
        title: 'Legado y Regreso',
        subtitle: 'Entregas 4 y 5',
        entries: [
          { order: 4, imdbId: 'tt1194173', title: 'El Legado de Bourne', year: '2012', imdbRating: '6.6' },
          { order: 5, imdbId: 'tt4196776', title: 'Jason Bourne', year: '2016', imdbRating: '6.6' }
        ]
      }
    ]
  },
  {
    id: 'mad-max',
    title: 'Mad Max — El Páramo',
    category: 'Acción',
    description: 'La saga postapocalíptica de George Miller: clásicos de Mel Gibson y la era moderna con Fury Road y Furiosa.',
    coverImdbId: 'tt1392190',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    popularityRank: 21,
    subLevels: [
      {
        id: 'madmax-modern',
        title: 'Era Moderna (Fury Road y Furiosa)',
        subtitle: 'Tom Hardy, Charlize Theron y Anya Taylor-Joy',
        entries: [
          { order: 1, imdbId: 'tt1392190', title: 'Mad Max: Furia en el Camino', year: '2015', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt12037194', title: 'Furiosa: De la Saga Mad Max', year: '2024', imdbRating: '7.5' }
        ]
      },
      {
        id: 'madmax-classic',
        title: 'Trilogía Clásica (Mel Gibson)',
        subtitle: '1979–1985',
        entries: [
          { order: 1, imdbId: 'tt0079501', title: 'Mad Max: Salvajes de Autopista', year: '1979', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt0082694', title: 'Mad Max 2: El Guerrero de la Carretera', year: '1981', imdbRating: '7.6' },
          { order: 3, imdbId: 'tt0089530', title: 'Mad Max: Más Allá de la Cúpula del Trueno', year: '1985', imdbRating: '6.2' }
        ]
      }
    ]
  },
  {
    id: 'x-men-universe',
    title: 'X-Men, Wolverine y Deadpool',
    category: 'Superhéroes',
    description: 'El universo mutante completo dividido en Trilogía Original, Nueva Generación, Saga Wolverine y Deadpool.',
    coverImdbId: 'tt3315342',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    popularityRank: 16,
    subLevels: [
      {
        id: 'xmen-original',
        title: 'Trilogía Original X-Men',
        subtitle: 'Profesor X y Magneto (2000–2006)',
        entries: [
          { order: 1, imdbId: 'tt0120903', title: 'X-Men', year: '2000', imdbRating: '7.3' },
          { order: 2, imdbId: 'tt0290334', title: 'X-Men 2', year: '2003', imdbRating: '7.4' },
          { order: 3, imdbId: 'tt0376994', title: 'X-Men: La Batalla Final', year: '2006', imdbRating: '6.6' }
        ]
      },
      {
        id: 'xmen-first-class',
        title: 'Nueva Generación (Precuelas)',
        subtitle: 'Primera Generación y Días del Futuro Pasado',
        entries: [
          { order: 1, imdbId: 'tt1270798', title: 'X-Men: Primera Generación', year: '2011', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt1877832', title: 'X-Men: Días del Futuro Pasado', year: '2014', imdbRating: '7.9' },
          { order: 3, imdbId: 'tt3385516', title: 'X-Men: Apocalipsis', year: '2016', imdbRating: '6.8' }
        ]
      },
      {
        id: 'xmen-wolverine-deadpool',
        title: 'Logan y Deadpool',
        subtitle: 'Las entregas más aclamadas del universo mutante',
        entries: [
          { order: 1, imdbId: 'tt3315342', title: 'Logan', year: '2017', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt1431045', title: 'Deadpool', year: '2016', imdbRating: '8.0' },
          { order: 3, imdbId: 'tt5463162', title: 'Deadpool 2', year: '2018', imdbRating: '7.6' }
        ]
      }
    ]
  },
  {
    id: 'james-bond-007',
    title: 'James Bond 007',
    category: 'Acción',
    description: 'La saga completa de Daniel Craig en orden narrativo y los clásicos más aclamados del agente 007.',
    coverImdbId: 'tt1074638',
    genres: ['Acción', 'Aventura', 'Thriller'],
    popularityRank: 7,
    subLevels: [
      {
        id: 'bond-craig',
        title: 'Saga Completa Daniel Craig',
        subtitle: 'Arco continuo de 5 películas',
        entries: [
          { order: 1, imdbId: 'tt0381061', title: 'Casino Royale', year: '2006', imdbRating: '8.0' },
          { order: 2, imdbId: 'tt0830515', title: 'Quantum of Solace', year: '2008', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt1074638', title: 'Skyfall', year: '2012', imdbRating: '7.8' },
          { order: 4, imdbId: 'tt2379713', title: 'Spectre', year: '2015', imdbRating: '6.8' },
          { order: 5, imdbId: 'tt2382320', title: 'Sin Tiempo para Morir', year: '2021', imdbRating: '7.3' }
        ]
      },
      {
        id: 'bond-classics',
        title: 'Clásicos Icónicos 007',
        subtitle: 'Connery y Brosnan',
        entries: [
          { order: 1, imdbId: 'tt0058150', title: 'Goldfinger', year: '1964', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt0057076', title: 'Desde Rusia con Amor', year: '1963', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt0113189', title: 'GoldenEye', year: '1995', imdbRating: '7.2' }
        ]
      }
    ]
  },
  {
    id: 'mission-impossible',
    title: 'Misión: Imposible',
    category: 'Acción',
    description: 'Todas las misiones de Ethan Hunt (Tom Cruise) desde el clásico de 1996 hasta Sentencia Mortal.',
    coverImdbId: 'tt4912910',
    genres: ['Acción', 'Aventura', 'Thriller'],
    popularityRank: 18,
    subLevels: [
      {
        id: 'mi-classic',
        title: 'Trilogía Clásica (1996–2006)',
        subtitle: 'De Palma, John Woo y J.J. Abrams',
        entries: [
          { order: 1, imdbId: 'tt0117060', title: 'Misión: Imposible', year: '1996', imdbRating: '7.2' },
          { order: 2, imdbId: 'tt0120755', title: 'Misión: Imposible 2', year: '2000', imdbRating: '6.1' },
          { order: 3, imdbId: 'tt0317919', title: 'Misión: Imposible III', year: '2006', imdbRating: '6.9' }
        ]
      },
      {
        id: 'mi-modern',
        title: 'Era Moderna (2011–2023)',
        subtitle: 'Protocolo Fantasma hasta Sentencia Mortal',
        entries: [
          { order: 4, imdbId: 'tt1229238', title: 'Misión: Imposible — Protocolo Fantasma', year: '2011', imdbRating: '7.4' },
          { order: 5, imdbId: 'tt2381249', title: 'Misión: Imposible — Nación Secreta', year: '2015', imdbRating: '7.4' },
          { order: 6, imdbId: 'tt4912910', title: 'Misión: Imposible — Fallout', year: '2018', imdbRating: '7.7' },
          { order: 7, imdbId: 'tt9603212', title: 'Misión: Imposible — Sentencia Mortal (Parte 1)', year: '2023', imdbRating: '7.7' }
        ]
      }
    ]
  },
  {
    id: 'kung-fu-panda',
    title: 'Kung Fu Panda',
    category: 'Animación',
    description: 'Las aventuras de Po, el Guerrero Dragón, junto al Maestro Shifu y los Cinco Furiosos.',
    coverImdbId: 'tt0441773',
    genres: ['Animación', 'Acción', 'Comedia', 'Familiar'],
    popularityRank: 28,
    subLevels: [
      {
        id: 'kfp-all',
        title: 'Tetralogía del Guerrero Dragón (1–4)',
        subtitle: '2008–2024',
        entries: [
          { order: 1, imdbId: 'tt0441773', title: 'Kung Fu Panda', year: '2008', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt1302011', title: 'Kung Fu Panda 2', year: '2011', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt2267968', title: 'Kung Fu Panda 3', year: '2016', imdbRating: '7.1' },
          { order: 4, imdbId: 'tt21692408', title: 'Kung Fu Panda 4', year: '2024', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'the-matrix',
    title: 'The Matrix',
    category: 'Ciencia Ficción',
    description: 'El universo cyberpunk creado por las Wachowski: trilogía original, antología animada y regreso.',
    coverImdbId: 'tt0133093',
    genres: ['Ciencia Ficción', 'Acción'],
    popularityRank: 19,
    subLevels: [
      {
        id: 'matrix-trilogy',
        title: 'Trilogía Original',
        subtitle: 'La historia de Neo, Morfeo y Trinity',
        entries: [
          { order: 1, imdbId: 'tt0133093', title: 'The Matrix', year: '1999', imdbRating: '8.7' },
          { order: 2, imdbId: 'tt0234215', title: 'The Matrix Reloaded', year: '2003', imdbRating: '7.2' },
          { order: 3, imdbId: 'tt0242653', title: 'The Matrix Revolutions', year: '2003', imdbRating: '6.7' }
        ]
      },
      {
        id: 'matrix-expanded',
        title: 'Animación y Regreso',
        subtitle: 'Expansión del lore y capítulo 4',
        entries: [
          { order: 4, imdbId: 'tt0328832', title: 'The Animatrix', year: '2003', imdbRating: '7.3', note: 'Animación' },
          { order: 5, imdbId: 'tt10838180', title: 'The Matrix Resurrections', year: '2021', imdbRating: '5.7' }
        ]
      }
    ]
  },
  {
    id: 'alien-predator',
    title: 'Alien y Depredador',
    category: 'Terror',
    description: 'El terror espacial definitivo: cuadrilogía de Ellen Ripley, precuelas de Ridley Scott, Romulus y la saga Depredador.',
    coverImdbId: 'tt0078748',
    genres: ['Ciencia Ficción', 'Terror', 'Acción'],
    popularityRank: 22,
    subLevels: [
      {
        id: 'alien-quadrilogy',
        title: 'Cuadrilogía Alien (Saga Ripley)',
        subtitle: 'Del Nostromo a la resurrección',
        entries: [
          { order: 1, imdbId: 'tt0078748', title: 'Alien, el Octavo Pasajero', year: '1979', imdbRating: '8.5' },
          { order: 2, imdbId: 'tt0090605', title: 'Aliens: El Regreso', year: '1986', imdbRating: '8.4' },
          { order: 3, imdbId: 'tt0103644', title: 'Alien³', year: '1992', imdbRating: '6.4' },
          { order: 4, imdbId: 'tt0118583', title: 'Alien: Resurrección', year: '1997', imdbRating: '6.2' }
        ]
      },
      {
        id: 'alien-modern',
        title: 'Precuelas y Nueva Era',
        subtitle: 'Prometheus, Covenant y Romulus',
        entries: [
          { order: 1, imdbId: 'tt1446714', title: 'Prometheus', year: '2012', imdbRating: '7.0' },
          { order: 2, imdbId: 'tt2316204', title: 'Alien: Covenant', year: '2017', imdbRating: '6.4' },
          { order: 3, imdbId: 'tt18412256', title: 'Alien: Romulus', year: '2024', imdbRating: '7.2' }
        ]
      },
      {
        id: 'predator-branch',
        title: 'Rama Depredador (Predator)',
        subtitle: 'Cazadores Yautja',
        entries: [
          { order: 1, imdbId: 'tt0093773', title: 'Depredador', year: '1987', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt1424381', title: 'Depredadores', year: '2010', imdbRating: '6.4' },
          { order: 3, imdbId: 'tt11866324', title: 'Prey (La Presa)', year: '2022', imdbRating: '7.1' }
        ]
      }
    ]
  },
  {
    id: 'pirates-caribbean',
    title: 'Piratas del Caribe',
    category: 'Fantasía',
    description: 'Todas las aventuras del Capitán Jack Sparrow a bordo de La Perla Negra.',
    coverImdbId: 'tt0325980',
    genres: ['Aventura', 'Fantasía', 'Acción'],
    popularityRank: 16,
    subLevels: [
      {
        id: 'potc-original',
        title: 'Trilogía Original (Gore Verbinski)',
        subtitle: 'Jack Sparrow, Will Turner y Elizabeth Swann',
        entries: [
          { order: 1, imdbId: 'tt0325980', title: 'La Maldición de la Perla Negra', year: '2003', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt0383574', title: 'El Cofre del Hombre Muerto', year: '2006', imdbRating: '7.4' },
          { order: 3, imdbId: 'tt0449088', title: 'En el Fin del Mundo', year: '2007', imdbRating: '7.1' }
        ]
      },
      {
        id: 'potc-later',
        title: 'Nuevas Travesías',
        subtitle: 'Entregas 4 y 5',
        entries: [
          { order: 4, imdbId: 'tt1298650', title: 'En Mareas Misteriosas', year: '2011', imdbRating: '6.6' },
          { order: 5, imdbId: 'tt1790809', title: 'La Venganza de Salazar', year: '2017', imdbRating: '6.5' }
        ]
      }
    ]
  },
  {
    id: 'oceans-saga',
    title: 'La Gran Estafa (Ocean’s)',
    category: 'Suspense',
    description: 'Los robos más elegantes de Las Vegas y Europa con Danny Ocean (George Clooney y Brad Pitt).',
    coverImdbId: 'tt0240772',
    genres: ['Crimen', 'Thriller', 'Comedia'],
    popularityRank: 32,
    subLevels: [
      {
        id: 'oceans-trilogy',
        title: 'Trilogía Steven Soderbergh',
        subtitle: 'Ocean’s 11, 12 y 13',
        entries: [
          { order: 1, imdbId: 'tt0240772', title: 'La Gran Estafa (Ocean’s Eleven)', year: '2001', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt0349903', title: 'La Nueva Gran Estafa (Ocean’s Twelve)', year: '2004', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt0496806', title: 'Ahora Son 13 (Ocean’s Thirteen)', year: '2007', imdbRating: '6.9' }
        ]
      },
      {
        id: 'oceans-spinoff',
        title: 'Spin-off',
        subtitle: 'Debbie Ocean en la Gala del Met',
        entries: [
          { order: 1, imdbId: 'tt5164214', title: 'Ocean’s 8: Las Estafadoras', year: '2018', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'die-hard',
    title: 'Duro de Matar (Die Hard)',
    category: 'Acción',
    description: 'Bruce Willis como John McClane, el policía que redefinió el cine de acción moderno.',
    coverImdbId: 'tt0095016',
    genres: ['Acción', 'Thriller'],
    popularityRank: 30,
    subLevels: [
      {
        id: 'dh-classic',
        title: 'Trilogía Clásica (1988–1995)',
        subtitle: 'Torre Nakatomi, Aeropuerto y Nueva York',
        entries: [
          { order: 1, imdbId: 'tt0095016', title: 'Duro de Matar', year: '1988', imdbRating: '8.2' },
          { order: 2, imdbId: 'tt0099423', title: 'Duro de Matar 2', year: '1990', imdbRating: '7.1' },
          { order: 3, imdbId: 'tt0112864', title: 'Duro de Matar: La Venganza', year: '1995', imdbRating: '7.6' }
        ]
      },
      {
        id: 'dh-modern',
        title: 'Entregas 4 y 5',
        subtitle: 'Regreso de McClane',
        entries: [
          { order: 4, imdbId: 'tt0337978', title: 'Duro de Matar 4.0', year: '2007', imdbRating: '7.1' },
          { order: 5, imdbId: 'tt1606378', title: 'Un Buen Día para Morir', year: '2013', imdbRating: '5.2' }
        ]
      }
    ]
  },
  {
    id: 'lethal-weapon',
    title: 'Arma Mortal (Lethal Weapon)',
    category: 'Acción',
    description: 'Mel Gibson y Danny Glover en la saga buddy-cop más influyente del cine de acción.',
    coverImdbId: 'tt0093409',
    genres: ['Acción', 'Crimen', 'Thriller'],
    popularityRank: 39,
    subLevels: [
      {
        id: 'lw-all',
        title: 'Tetralogía Riggs y Murtaugh',
        subtitle: '1987–1998',
        entries: [
          { order: 1, imdbId: 'tt0093409', title: 'Arma Mortal', year: '1987', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt0097733', title: 'Arma Mortal 2', year: '1989', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt0104714', title: 'Arma Mortal 3', year: '1992', imdbRating: '6.7' },
          { order: 4, imdbId: 'tt0122151', title: 'Arma Mortal 4', year: '1998', imdbRating: '6.6' }
        ]
      }
    ]
  },
  {
    id: 'rocky-creed',
    title: 'Rocky y Creed',
    category: 'Clásicos',
    description: 'La historia deportiva más grande del cine: de Filadelfia al legado de Adonis Creed.',
    coverImdbId: 'tt0075148',
    genres: ['Drama', 'Deportes'],
    popularityRank: 21,
    subLevels: [
      {
        id: 'rocky-saga',
        title: 'Saga Rocky Balboa (1–6)',
        subtitle: 'Sylvester Stallone',
        entries: [
          { order: 1, imdbId: 'tt0075148', title: 'Rocky', year: '1976', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt0079817', title: 'Rocky II', year: '1979', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt0084602', title: 'Rocky III', year: '1982', imdbRating: '6.8' },
          { order: 4, imdbId: 'tt0089927', title: 'Rocky IV', year: '1985', imdbRating: '6.9' },
          { order: 5, imdbId: 'tt0100507', title: 'Rocky V', year: '1990', imdbRating: '5.4' },
          { order: 6, imdbId: 'tt0479143', title: 'Rocky Balboa', year: '2006', imdbRating: '7.1' }
        ]
      },
      {
        id: 'creed-trilogy',
        title: 'Trilogía Creed',
        subtitle: 'El legado de Adonis Creed',
        entries: [
          { order: 1, imdbId: 'tt3076658', title: 'Creed: La Leyenda de Rocky', year: '2015', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt6343314', title: 'Creed II: Defendiendo el Legado', year: '2018', imdbRating: '7.1' },
          { order: 3, imdbId: 'tt11145118', title: 'Creed III', year: '2023', imdbRating: '6.7' }
        ]
      }
    ]
  },
  {
    id: 'karate-kid-cobra-kai',
    title: 'Karate Kid y Cobra Kai',
    category: 'Clásicos',
    description: 'Daniel LaRusso y el Sr. Miyagi desde los años 80 hasta el fenómeno global Cobra Kai.',
    coverImdbId: 'tt0087538',
    genres: ['Acción', 'Drama', 'Deportes'],
    popularityRank: 34,
    subLevels: [
      {
        id: 'kk-trilogy',
        title: 'Trilogía Clásica (1984–1989)',
        subtitle: 'Ralph Macchio y Pat Morita',
        entries: [
          { order: 1, imdbId: 'tt0087538', title: 'Karate Kid', year: '1984', imdbRating: '7.3' },
          { order: 2, imdbId: 'tt0091326', title: 'Karate Kid II', year: '1986', imdbRating: '6.1' },
          { order: 3, imdbId: 'tt0097647', title: 'Karate Kid III', year: '1989', imdbRating: '5.3' }
        ]
      },
      {
        id: 'kk-modern',
        title: 'Reinicio y Serie Secuela',
        subtitle: 'Cobra Kai y versión 2010',
        entries: [
          { order: 1, imdbId: 'tt7221388', title: 'Cobra Kai', year: '2018', imdbRating: '8.4', type: 'series', note: 'Serie' },
          { order: 2, imdbId: 'tt1155076', title: 'The Karate Kid (Jackie Chan)', year: '2010', imdbRating: '6.2' }
        ]
      }
    ]
  },
  {
    id: 'a-quiet-place',
    title: 'Un Lugar en Silencio (A Quiet Place)',
    category: 'Terror',
    description: 'Thriller de supervivencia donde el mínimo sonido puede ser mortal.',
    coverImdbId: 'tt6644200',
    genres: ['Terror', 'Ciencia Ficción', 'Thriller'],
    popularityRank: 35,
    subLevels: [
      {
        id: 'aqp-saga',
        title: 'Trilogía del Silencio',
        subtitle: 'La familia Abbott y el Día Uno',
        entries: [
          { order: 1, imdbId: 'tt6644200', title: 'Un Lugar en Silencio', year: '2018', imdbRating: '7.5' },
          { order: 2, imdbId: 'tt8332922', title: 'Un Lugar en Silencio: Parte II', year: '2020', imdbRating: '7.2' },
          { order: 3, imdbId: 'tt13433802', title: 'Un Lugar en Silencio: Día Uno', year: '2024', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'the-equalizer',
    title: 'El Justiciero (The Equalizer)',
    category: 'Acción',
    description: 'Denzel Washington como Robert McCall en la trilogía de acción de Antoine Fuqua.',
    coverImdbId: 'tt0455944',
    genres: ['Acción', 'Crimen', 'Thriller'],
    popularityRank: 37,
    subLevels: [
      {
        id: 'eq-trilogy',
        title: 'Trilogía Robert McCall',
        subtitle: '2014–2023',
        entries: [
          { order: 1, imdbId: 'tt0455944', title: 'El Justiciero', year: '2014', imdbRating: '7.2' },
          { order: 2, imdbId: 'tt3766354', title: 'El Justiciero 2', year: '2018', imdbRating: '6.7' },
          { order: 3, imdbId: 'tt17024450', title: 'El Justiciero: Capítulo Final', year: '2023', imdbRating: '6.8' }
        ]
      }
    ]
  },
  {
    id: 'kingsman',
    title: 'Kingsman',
    category: 'Acción',
    description: 'Espionaje británico estilizado, humor irreverente y coreografías espectaculares.',
    coverImdbId: 'tt2802144',
    genres: ['Acción', 'Aventura', 'Comedia'],
    popularityRank: 40,
    subLevels: [
      {
        id: 'kingsman-all',
        title: 'Saga Servicio Secreto y Precuela',
        subtitle: 'Eggsy, Harry Hart y el origen de Kingsman',
        entries: [
          { order: 1, imdbId: 'tt2802144', title: 'Kingsman: El Servicio Secreto', year: '2014', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt4649466', title: 'Kingsman: El Círculo Dorado', year: '2017', imdbRating: '6.7' },
          { order: 3, imdbId: 'tt6856242', title: 'King’s Man: El Origen', year: '2021', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'shrek-universe',
    title: 'Shrek y El Gato con Botas',
    category: 'Animación',
    description: 'El reino de Muy Muy Lejano al completo: las cuatro entregas de Shrek y las dos aventuras del Gato con Botas.',
    coverImdbId: 'tt0126029',
    genres: ['Animación', 'Familiar', 'Comedia', 'Fantasía'],
    popularityRank: 19,
    subLevels: [
      {
        id: 'shrek-main',
        title: 'Saga Principal Shrek (1–4)',
        subtitle: 'Shrek, Burro y Fiona',
        entries: [
          { order: 1, imdbId: 'tt0126029', title: 'Shrek', year: '2001', imdbRating: '7.9' },
          { order: 2, imdbId: 'tt0298148', title: 'Shrek 2', year: '2004', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt0413267', title: 'Shrek Tercero', year: '2007', imdbRating: '6.1' },
          { order: 4, imdbId: 'tt0892791', title: 'Shrek Para Siempre', year: '2010', imdbRating: '6.3' }
        ]
      },
      {
        id: 'puss-in-boots',
        title: 'Saga El Gato con Botas',
        subtitle: 'Spin-offs estelares',
        entries: [
          { order: 1, imdbId: 'tt0448694', title: 'El Gato con Botas', year: '2011', imdbRating: '6.6' },
          { order: 2, imdbId: 'tt3915174', title: 'El Gato con Botas: El Último Deseo', year: '2022', imdbRating: '7.8' }
        ]
      }
    ]
  },
  {
    id: 'hunger-games',
    title: 'Los Juegos del Hambre',
    category: 'Ciencia Ficción',
    description: 'La rebelión de Panem completa: tetralogía de Katniss Everdeen y la precuela del joven Snow.',
    coverImdbId: 'tt1392170',
    genres: ['Ciencia Ficción', 'Aventura', 'Acción'],
    popularityRank: 15,
    subLevels: [
      {
        id: 'hg-katniss',
        title: 'Tetralogía Katniss Everdeen',
        subtitle: 'De los 74º Juegos al Sinsajo',
        entries: [
          { order: 1, imdbId: 'tt1392170', title: 'Los Juegos del Hambre', year: '2012', imdbRating: '7.2' },
          { order: 2, imdbId: 'tt1951264', title: 'Los Juegos del Hambre: En Llamas', year: '2013', imdbRating: '7.5' },
          { order: 3, imdbId: 'tt1951265', title: 'Sinsajo — Parte 1', year: '2014', imdbRating: '6.6' },
          { order: 4, imdbId: 'tt1951266', title: 'Sinsajo — Parte 2', year: '2015', imdbRating: '6.6' }
        ]
      },
      {
        id: 'hg-prequel',
        title: 'Precuela de Panem',
        subtitle: '64 años antes de Katniss',
        entries: [
          { order: 1, imdbId: 'tt10545296', title: 'Balada de Pájaros Cantores y Serpientes', year: '2023', imdbRating: '6.7' }
        ]
      }
    ]
  },
  {
    id: 'dceu-justice-league',
    title: 'Universo DC (Superman, Wonder Woman y Liga de la Justicia)',
    category: 'Superhéroes',
    description: 'El arco principal de superhéroes de DC Comics desde El Hombre de Acero hasta la versión de Zack Snyder.',
    coverImdbId: 'tt12361974',
    genres: ['Acción', 'Aventura', 'Ciencia Ficción'],
    popularityRank: 10,
    subLevels: [
      {
        id: 'dc-snyder-core',
        title: 'Arco Principal Liga de la Justicia',
        subtitle: 'Superman, Batman y Wonder Woman',
        entries: [
          { order: 1, imdbId: 'tt0770828', title: 'El Hombre de Acero', year: '2013', imdbRating: '7.1' },
          { order: 2, imdbId: 'tt2975590', title: 'Batman vs Superman: El Origen de la Justicia', year: '2016', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt0451279', title: 'Mujer Maravilla (Wonder Woman)', year: '2017', imdbRating: '7.3' },
          { order: 4, imdbId: 'tt12361974', title: 'La Liga de la Justicia de Zack Snyder', year: '2021', imdbRating: '7.9' }
        ]
      },
      {
        id: 'dc-solo-hits',
        title: 'Aventuras Individuales DC',
        subtitle: 'Aquaman, El Escuadrón Suicida y Shazam',
        entries: [
          { order: 1, imdbId: 'tt1477834', title: 'Aquaman', year: '2018', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt0448115', title: '¡Shazam!', year: '2019', imdbRating: '7.0' },
          { order: 3, imdbId: 'tt6334354', title: 'El Escuadrón Suicida (James Gunn)', year: '2021', imdbRating: '7.2' }
        ]
      }
    ]
  },
  {
    id: 'terminator',
    title: 'Terminator',
    category: 'Ciencia Ficción',
    description: 'La guerra contra Skynet: los dos clásicos insuperables de James Cameron y sus secuelas.',
    coverImdbId: 'tt0103064',
    genres: ['Ciencia Ficción', 'Acción'],
    popularityRank: 18,
    subLevels: [
      {
        id: 'term-cameron',
        title: 'Clásicos de James Cameron',
        subtitle: 'Sarah y John Connor',
        entries: [
          { order: 1, imdbId: 'tt0088247', title: 'The Terminator', year: '1984', imdbRating: '8.1' },
          { order: 2, imdbId: 'tt0103064', title: 'Terminator 2: El Juicio Final', year: '1991', imdbRating: '8.6' }
        ]
      },
      {
        id: 'term-sequels',
        title: 'Secuelas y Líneas Alternas',
        subtitle: 'Entregas 3 a 6',
        entries: [
          { order: 3, imdbId: 'tt0181852', title: 'Terminator 3: La Rebelión de las Máquinas', year: '2003', imdbRating: '6.3' },
          { order: 4, imdbId: 'tt0438488', title: 'Terminator Salvation', year: '2009', imdbRating: '6.5' },
          { order: 5, imdbId: 'tt1340138', title: 'Terminator Génesis', year: '2015', imdbRating: '6.3' },
          { order: 6, imdbId: 'tt6450804', title: 'Terminator: Destino Oscuro', year: '2019', imdbRating: '6.2' }
        ]
      }
    ]
  },
  {
    id: 'rambo',
    title: 'Rambo',
    category: 'Acción',
    description: 'Sylvester Stallone como John Rambo desde Acorralado (1982) hasta Last Blood.',
    coverImdbId: 'tt0083944',
    genres: ['Acción', 'Aventura', 'Thriller'],
    popularityRank: 31,
    subLevels: [
      {
        id: 'rambo-classic',
        title: 'Trilogía Clásica (1982–1988)',
        subtitle: 'Los años 80 de John Rambo',
        entries: [
          { order: 1, imdbId: 'tt0083944', title: 'Rambo: Acorralado (First Blood)', year: '1982', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt0089880', title: 'Rambo: Acorralado Parte II', year: '1985', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt0095956', title: 'Rambo III', year: '1988', imdbRating: '5.8' }
        ]
      },
      {
        id: 'rambo-modern',
        title: 'Etapa Final (2008–2019)',
        subtitle: 'Entregas 4 y 5',
        entries: [
          { order: 4, imdbId: 'tt0462499', title: 'Rambo IV: Regreso al Infierno', year: '2008', imdbRating: '7.0' },
          { order: 5, imdbId: 'tt1206885', title: 'Rambo: Last Blood', year: '2019', imdbRating: '6.1' }
        ]
      }
    ]
  },
  {
    id: 'ghostbusters',
    title: 'Cazafantasmas (Ghostbusters)',
    category: 'Clásicos',
    description: 'Los clásicos ochenteros de Nueva York y el renacimiento moderno con la familia Spengler.',
    coverImdbId: 'tt0087332',
    genres: ['Comedia', 'Fantasía', 'Ciencia Ficción'],
    popularityRank: 35,
    subLevels: [
      {
        id: 'gb-classic',
        title: 'Duología Clásica (Bill Murray)',
        subtitle: '1984–1989',
        entries: [
          { order: 1, imdbId: 'tt0087332', title: 'Los Cazafantasmas', year: '1984', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt0097428', title: 'Los Cazafantasmas 2', year: '1989', imdbRating: '6.6' }
        ]
      },
      {
        id: 'gb-new',
        title: 'Nueva Generación',
        subtitle: 'El Legado e Imperio Helado',
        entries: [
          { order: 3, imdbId: 'tt4513678', title: 'Cazafantasmas: El Legado', year: '2021', imdbRating: '7.0' },
          { order: 4, imdbId: 'tt21235248', title: 'Cazafantasmas: Apocalipsis Fantasma', year: '2024', imdbRating: '6.1' }
        ]
      }
    ]
  },
  {
    id: 'monsterverse',
    title: 'MonsterVerse (Godzilla y King Kong)',
    category: 'Ciencia Ficción',
    description: 'Titanes colosales: Godzilla, Kong en la Isla Calavera, sus batallas épicas y la serie Monarch.',
    coverImdbId: 'tt5034838',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    popularityRank: 23,
    subLevels: [
      {
        id: 'mv-films',
        title: 'Películas de los Titanes',
        subtitle: 'En orden cronológico del MonsterVerse',
        entries: [
          { order: 1, imdbId: 'tt0831387', title: 'Godzilla', year: '2014', imdbRating: '6.4' },
          { order: 2, imdbId: 'tt3731562', title: 'Kong: La Isla Calavera', year: '2017', imdbRating: '6.7' },
          { order: 3, imdbId: 'tt3741700', title: 'Godzilla II: El Rey de los Monstruos', year: '2019', imdbRating: '6.0' },
          { order: 4, imdbId: 'tt5034838', title: 'Godzilla vs. Kong', year: '2021', imdbRating: '6.3' },
          { order: 5, imdbId: 'tt14539740', title: 'Godzilla y Kong: El Nuevo Imperio', year: '2024', imdbRating: '6.1' }
        ]
      },
      {
        id: 'mv-series',
        title: 'Serie del Universo',
        subtitle: 'Secretos de la organización Monarch',
        entries: [
          { order: 1, imdbId: 'tt17220216', title: 'Monarch: El Legado de los Monstruos', year: '2023', imdbRating: '7.0', type: 'series', note: 'Serie' }
        ]
      }
    ]
  },
  {
    id: 'despicable-me-minions',
    title: 'Mi Villano Favorito y Minions',
    category: 'Animación',
    description: 'La franquicia animada más taquillera del mundo con Gru, sus hijas y los Minions.',
    coverImdbId: 'tt1323594',
    genres: ['Animación', 'Comedia', 'Familiar'],
    popularityRank: 12,
    subLevels: [
      {
        id: 'dm-main',
        title: 'Saga Mi Villano Favorito (1–4)',
        subtitle: 'Las aventuras de Gru',
        entries: [
          { order: 1, imdbId: 'tt1323594', title: 'Mi Villano Favorito', year: '2010', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt1690953', title: 'Mi Villano Favorito 2', year: '2013', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt3469046', title: 'Mi Villano Favorito 3', year: '2017', imdbRating: '6.2' },
          { order: 4, imdbId: 'tt7510222', title: 'Mi Villano Favorito 4', year: '2024', imdbRating: '6.2' }
        ]
      },
      {
        id: 'dm-minions',
        title: 'Precuelas Minions',
        subtitle: 'Antes de conocer a Gru y sus inicios',
        entries: [
          { order: 1, imdbId: 'tt2293640', title: 'Minions', year: '2015', imdbRating: '6.4' },
          { order: 2, imdbId: 'tt5113044', title: 'Minions: Nace un Villano', year: '2022', imdbRating: '6.5' }
        ]
      }
    ]
  },
  {
    id: 'bad-boys',
    title: 'Bad Boys (Dos Policías Rebeldes)',
    category: 'Acción',
    description: 'Will Smith y Martin Lawrence en las cuatro entregas de acción y comedia en Miami.',
    coverImdbId: 'tt0112442',
    genres: ['Acción', 'Comedia', 'Crimen'],
    popularityRank: 31,
    subLevels: [
      {
        id: 'bb-all',
        title: 'Tetralogía Mike Lowrey y Marcus Burnett',
        subtitle: '1995–2024',
        entries: [
          { order: 1, imdbId: 'tt0112442', title: 'Dos Policías Rebeldes (Bad Boys)', year: '1995', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt0172156', title: 'Dos Policías Rebeldes II', year: '2003', imdbRating: '6.6' },
          { order: 3, imdbId: 'tt1502397', title: 'Bad Boys para Siempre', year: '2020', imdbRating: '6.5' },
          { order: 4, imdbId: 'tt4919268', title: 'Bad Boys: Hasta la Muerte', year: '2024', imdbRating: '6.5' }
        ]
      }
    ]
  },
  {
    id: 'jurassic',
    title: 'Jurassic Park y Jurassic World',
    category: 'Ciencia Ficción',
    description: 'Las dos trilogías completas de dinosaurios en Isla Nublar y el mundo moderno.',
    coverImdbId: 'tt0107290',
    genres: ['Aventura', 'Ciencia Ficción', 'Acción'],
    popularityRank: 9,
    subLevels: [
      {
        id: 'jp-classic',
        title: 'Trilogía Jurassic Park',
        subtitle: 'Isla Nublar e Isla Sorna',
        entries: [
          { order: 1, imdbId: 'tt0107290', title: 'Parque Jurásico', year: '1993', imdbRating: '8.2' },
          { order: 2, imdbId: 'tt0119567', title: 'El Mundo Perdido: Jurassic Park', year: '1997', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt0163025', title: 'Parque Jurásico III', year: '2001', imdbRating: '5.9' }
        ]
      },
      {
        id: 'jw-trilogy',
        title: 'Trilogía Jurassic World',
        subtitle: 'La reapertura del parque y el dominio global',
        entries: [
          { order: 4, imdbId: 'tt0369610', title: 'Jurassic World', year: '2015', imdbRating: '6.9' },
          { order: 5, imdbId: 'tt4881806', title: 'Jurassic World: El Reino Caído', year: '2018', imdbRating: '6.1' },
          { order: 6, imdbId: 'tt8041270', title: 'Jurassic World: Dominion', year: '2022', imdbRating: '5.6' }
        ]
      }
    ]
  },
  {
    id: 'narnia',
    title: 'Las Crónicas de Narnia',
    category: 'Fantasía',
    description: 'Los hermanos Pevensie cruzan el ropero hacia el reino mágico de Aslan.',
    coverImdbId: 'tt0363771',
    genres: ['Fantasía', 'Aventura', 'Familiar'],
    popularityRank: 34,
    subLevels: [
      {
        id: 'narnia-trilogy',
        title: 'Trilogía Cinematográfica',
        subtitle: '2005–2010',
        entries: [
          { order: 1, imdbId: 'tt0363771', title: 'El León, la Bruja y el Ropero', year: '2005', imdbRating: '6.9' },
          { order: 2, imdbId: 'tt0499448', title: 'El Príncipe Caspian', year: '2008', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt0980970', title: 'La Travesía del Viajero del Alba', year: '2010', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'men-in-black',
    title: 'Hombres de Negro (Men in Black)',
    category: 'Ciencia Ficción',
    description: 'Los Agentes J y K protegiendo la Tierra de amenazas extraterrestres con humor y gadgets.',
    coverImdbId: 'tt0119654',
    genres: ['Ciencia Ficción', 'Comedia', 'Acción'],
    popularityRank: 33,
    subLevels: [
      {
        id: 'mib-trilogy',
        title: 'Trilogía Will Smith y Tommy Lee Jones',
        subtitle: '1997–2012',
        entries: [
          { order: 1, imdbId: 'tt0119654', title: 'Hombres de Negro', year: '1997', imdbRating: '7.3' },
          { order: 2, imdbId: 'tt0120912', title: 'Hombres de Negro II', year: '2002', imdbRating: '6.2' },
          { order: 3, imdbId: 'tt1409024', title: 'Hombres de Negro III', year: '2012', imdbRating: '6.8' }
        ]
      },
      {
        id: 'mib-spinoff',
        title: 'Spin-off Internacional',
        subtitle: 'División de Londres',
        entries: [
          { order: 4, imdbId: 'tt2283336', title: 'Men in Black: Internacional', year: '2019', imdbRating: '5.6' }
        ]
      }
    ]
  },
  {
    id: 'ice-age',
    title: 'La Era de Hielo (Ice Age)',
    category: 'Animación',
    description: 'Manny, Sid, Diego y Scrat en sus cinco aventuras prehistóricas para toda la familia.',
    coverImdbId: 'tt0268380',
    genres: ['Animación', 'Comedia', 'Aventura', 'Familiar'],
    popularityRank: 25,
    subLevels: [
      {
        id: 'iceage-all',
        title: 'Saga Completa La Era de Hielo (1–5)',
        subtitle: '2002–2016',
        entries: [
          { order: 1, imdbId: 'tt0268380', title: 'La Era de Hielo', year: '2002', imdbRating: '7.5' },
          { order: 2, imdbId: 'tt0438097', title: 'La Era de Hielo 2: El Deshielo', year: '2006', imdbRating: '6.8' },
          { order: 3, imdbId: 'tt1080016', title: 'La Era de Hielo 3: El Origen de los Dinosaurios', year: '2009', imdbRating: '6.9' },
          { order: 4, imdbId: 'tt1667889', title: 'La Era de Hielo 4: La Formación de los Continentes', year: '2012', imdbRating: '6.5' },
          { order: 5, imdbId: 'tt3416828', title: 'La Era de Hielo 5: Choque de Mundos', year: '2016', imdbRating: '5.7' }
        ]
      }
    ]
  },
  {
    id: 'taken',
    title: 'Búsqueda Implacable (Taken)',
    category: 'Acción',
    description: 'Liam Neeson como el exagente Bryan Mills en la famosa trilogía de rescate y acción.',
    coverImdbId: 'tt0936501',
    genres: ['Acción', 'Thriller'],
    popularityRank: 41,
    subLevels: [
      {
        id: 'taken-trilogy',
        title: 'Trilogía Bryan Mills',
        subtitle: 'París, Estambul y Los Ángeles',
        entries: [
          { order: 1, imdbId: 'tt0936501', title: 'Búsqueda Implacable (Taken)', year: '2008', imdbRating: '7.8' },
          { order: 2, imdbId: 'tt1397280', title: 'Búsqueda Implacable 2', year: '2012', imdbRating: '6.2' },
          { order: 3, imdbId: 'tt2446042', title: 'Búsqueda Implacable 3', year: '2014', imdbRating: '6.0' }
        ]
      }
    ]
  },
  {
    id: 'fast-and-furious',
    title: 'Rápidos y Furiosos (Fast & Furious)',
    category: 'Acción',
    description: 'Toda la saga de Dominic Toretto y su familia dividida en sus tres eras: carreras callejeras, espionaje global y nueva generación.',
    coverImdbId: 'tt1596343',
    genres: ['Acción', 'Crimen', 'Thriller'],
    popularityRank: 8,
    subLevels: [
      {
        id: 'ff-streets',
        title: 'Era Callejera (Entregas 1–4)',
        subtitle: 'Carreras clandestinas y orígenes',
        entries: [
          { order: 1, imdbId: 'tt0232500', title: 'Rápido y Furioso', year: '2001', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt0322259', title: 'Más Rápido, Más Furioso', year: '2003', imdbRating: '5.9' },
          { order: 3, imdbId: 'tt0463985', title: 'Rápido y Furioso: Reto Tokio', year: '2006', imdbRating: '6.1' },
          { order: 4, imdbId: 'tt1013752', title: 'Rápidos y Furiosos 4', year: '2009', imdbRating: '6.5' }
        ]
      },
      {
        id: 'ff-global',
        title: 'Era de Acción Global (Entregas 5–7)',
        subtitle: 'Río, Londres y Abu Dabi',
        entries: [
          { order: 5, imdbId: 'tt1596343', title: 'Rápidos y Furiosos: 5in Control', year: '2011', imdbRating: '7.3' },
          { order: 6, imdbId: 'tt1905041', title: 'Rápidos y Furiosos 6', year: '2013', imdbRating: '7.0' },
          { order: 7, imdbId: 'tt2820852', title: 'Rápidos y Furiosos 7', year: '2015', imdbRating: '7.1' }
        ]
      },
      {
        id: 'ff-modern',
        title: 'Tramo Final y Spin-off (Entregas 8–10)',
        subtitle: 'Misiones extremas y Hobbs & Shaw',
        entries: [
          { order: 8, imdbId: 'tt4630562', title: 'Rápidos y Furiosos 8', year: '2017', imdbRating: '6.6' },
          { order: 9, imdbId: 'tt6806448', title: 'Hobbs & Shaw', year: '2019', imdbRating: '6.5', note: 'Spin-off' },
          { order: 10, imdbId: 'tt5433138', title: 'Rápidos y Furiosos 9', year: '2021', imdbRating: '5.2' },
          { order: 11, imdbId: 'tt5433140', title: 'Rápidos y Furiosos X', year: '2023', imdbRating: '5.8' }
        ]
      }
    ]
  },
  {
    id: 'maze-runner',
    title: 'Maze Runner (Correr o Morir)',
    category: 'Ciencia Ficción',
    description: 'Thomas y los Habitantes escapando del Laberinto y la organización CRUEL.',
    coverImdbId: 'tt1790864',
    genres: ['Ciencia Ficción', 'Acción', 'Misterio'],
    popularityRank: 42,
    subLevels: [
      {
        id: 'mr-trilogy',
        title: 'Trilogía Completa (2014–2018)',
        subtitle: 'El Laberinto, Prueba de Fuego y La Cura Mortal',
        entries: [
          { order: 1, imdbId: 'tt1790864', title: 'Maze Runner: Correr o Morir', year: '2014', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt4046784', title: 'Maze Runner: Prueba de Fuego', year: '2015', imdbRating: '6.3' },
          { order: 3, imdbId: 'tt4500922', title: 'Maze Runner: La Cura Mortal', year: '2018', imdbRating: '6.3' }
        ]
      }
    ]
  },
  {
    id: 'scream',
    title: 'Scream (Ghostface)',
    category: 'Terror',
    description: 'El slasher de misterio creado por Wes Craven con seis entregas conectadas en Woodsboro y Nueva York.',
    coverImdbId: 'tt0117571',
    genres: ['Terror', 'Misterio'],
    popularityRank: 28,
    subLevels: [
      {
        id: 'scream-classic',
        title: 'Era Wes Craven (Scream 1–4)',
        subtitle: 'Sidney Prescott en Woodsboro',
        entries: [
          { order: 1, imdbId: 'tt0117571', title: 'Scream: Vigila Quién Llama', year: '1996', imdbRating: '7.4' },
          { order: 2, imdbId: 'tt0120082', title: 'Scream 2', year: '1997', imdbRating: '6.3' },
          { order: 3, imdbId: 'tt0134084', title: 'Scream 3', year: '2000', imdbRating: '5.6' },
          { order: 4, imdbId: 'tt1262416', title: 'Scream 4', year: '2011', imdbRating: '6.2' }
        ]
      },
      {
        id: 'scream-modern',
        title: 'Nueva Generación (Scream V y VI)',
        subtitle: 'Hermanas Carpenter',
        entries: [
          { order: 5, imdbId: 'tt11245972', title: 'Scream (2022)', year: '2022', imdbRating: '6.3' },
          { order: 6, imdbId: 'tt17663992', title: 'Scream VI', year: '2023', imdbRating: '6.5' }
        ]
      }
    ]
  },
  {
    id: 'transformers',
    title: 'Transformers',
    category: 'Ciencia Ficción',
    description: 'Autobots contra Decepticons: la era de Michael Bay, el reinicio Bumblebee y la aclamada animación Transformers One.',
    coverImdbId: 'tt0418279',
    genres: ['Acción', 'Ciencia Ficción', 'Aventura'],
    popularityRank: 13,
    subLevels: [
      {
        id: 'tf-reboot',
        title: 'Nueva Era y Cybertron (Recomendadas)',
        subtitle: 'Bumblebee, Bestias y Transformers One',
        entries: [
          { order: 1, imdbId: 'tt8864596', title: 'Transformers One', year: '2024', imdbRating: '7.6', note: 'Animación' },
          { order: 2, imdbId: 'tt4701182', title: 'Bumblebee', year: '2018', imdbRating: '6.7' },
          { order: 3, imdbId: 'tt5090568', title: 'Transformers: El Despertar de las Bestias', year: '2023', imdbRating: '6.0' }
        ]
      },
      {
        id: 'tf-bay',
        title: 'Saga Clásica Michael Bay (1–5)',
        subtitle: 'Optimus Prime en la Tierra',
        entries: [
          { order: 1, imdbId: 'tt0418279', title: 'Transformers', year: '2007', imdbRating: '7.0' },
          { order: 2, imdbId: 'tt1055369', title: 'Transformers: La Venganza de los Caídos', year: '2009', imdbRating: '6.0' },
          { order: 3, imdbId: 'tt1399103', title: 'Transformers: El Lado Oscuro de la Luna', year: '2011', imdbRating: '6.2' },
          { order: 4, imdbId: 'tt2109248', title: 'Transformers: La Era de la Extinción', year: '2014', imdbRating: '5.6' },
          { order: 5, imdbId: 'tt3371366', title: 'Transformers: El Último Caballero', year: '2017', imdbRating: '5.2' }
        ]
      }
    ]
  },
  {
    id: 'saw',
    title: 'Saw (El Juego del Miedo)',
    category: 'Terror',
    description: 'El rompecabezas macabro de Jigsaw (John Kramer): trilogía original, secuelas clave y el aclamado regreso Saw X.',
    coverImdbId: 'tt0387564',
    genres: ['Terror', 'Misterio', 'Thriller'],
    popularityRank: 30,
    subLevels: [
      {
        id: 'saw-core',
        title: 'Trilogía Original y Saw X',
        subtitle: 'Las entregas mejor valoradas de Jigsaw',
        entries: [
          { order: 1, imdbId: 'tt0387564', title: 'Saw (El Juego del Miedo)', year: '2004', imdbRating: '7.6' },
          { order: 2, imdbId: 'tt0432348', title: 'Saw II', year: '2005', imdbRating: '6.6' },
          { order: 3, imdbId: 'tt0489270', title: 'Saw III', year: '2006', imdbRating: '6.2' },
          { order: 4, imdbId: 'tt21807222', title: 'Saw X', year: '2023', imdbRating: '6.6' }
        ]
      },
      {
        id: 'saw-more',
        title: 'Continuaciones (Saw IV–VI)',
        subtitle: 'El legado de Hoffman',
        entries: [
          { order: 5, imdbId: 'tt0890870', title: 'Saw IV', year: '2007', imdbRating: '5.9' },
          { order: 6, imdbId: 'tt1132626', title: 'Saw V', year: '2008', imdbRating: '5.8' },
          { order: 7, imdbId: 'tt1233227', title: 'Saw VI', year: '2009', imdbRating: '6.0' }
        ]
      }
    ]
  },
  {
    id: 'underworld',
    title: 'Inframundo (Underworld)',
    category: 'Acción',
    description: 'La guerra milenaria entre vampiros y licántropos liderada por Selene (Kate Beckinsale).',
    coverImdbId: 'tt0320691',
    genres: ['Acción', 'Fantasía', 'Thriller'],
    popularityRank: 45,
    subLevels: [
      {
        id: 'uw-all',
        title: 'Saga Selene (5 Películas)',
        subtitle: '2003–2016',
        entries: [
          { order: 1, imdbId: 'tt0320691', title: 'Inframundo (Underworld)', year: '2003', imdbRating: '7.0' },
          { order: 2, imdbId: 'tt0401855', title: 'Inframundo: La Evolución', year: '2006', imdbRating: '6.7' },
          { order: 3, imdbId: 'tt0834001', title: 'Inframundo: La Rebelión de los Licántropos', year: '2009', imdbRating: '6.5' },
          { order: 4, imdbId: 'tt1496025', title: 'Inframundo: El Despertar', year: '2012', imdbRating: '6.3' },
          { order: 5, imdbId: 'tt3717252', title: 'Inframundo: Guerras de Sangre', year: '2016', imdbRating: '5.8' }
        ]
      }
    ]
  },
  {
    id: 'conjuring-universe',
    title: 'El Conjuro (Universo Expediente Warren)',
    category: 'Terror',
    description: 'Los casos paranormales de Ed y Lorraine Warren junto a los spin-offs de Annabelle y La Monja.',
    coverImdbId: 'tt1457767',
    genres: ['Terror', 'Misterio', 'Thriller'],
    popularityRank: 24,
    subLevels: [
      {
        id: 'conjuring-main',
        title: 'Trilogía Principal El Conjuro',
        subtitle: 'Los casos de los Warren',
        entries: [
          { order: 1, imdbId: 'tt1457767', title: 'El Conjuro (Expediente Warren)', year: '2013', imdbRating: '7.5' },
          { order: 2, imdbId: 'tt3065204', title: 'El Conjuro 2: El Caso Enfield', year: '2016', imdbRating: '7.3' },
          { order: 3, imdbId: 'tt7069210', title: 'El Conjuro 3: Obligado por el Demonio', year: '2021', imdbRating: '6.3' }
        ]
      },
      {
        id: 'conjuring-spinoffs',
        title: 'Spin-offs: Annabelle y La Monja',
        subtitle: 'Entidades del museo Warren',
        entries: [
          { order: 1, imdbId: 'tt3322940', title: 'Annabelle', year: '2014', imdbRating: '5.4' },
          { order: 2, imdbId: 'tt5140878', title: 'Annabelle: La Creación', year: '2017', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt5814060', title: 'La Monja', year: '2018', imdbRating: '5.3' },
          { order: 4, imdbId: 'tt10160976', title: 'La Monja II', year: '2023', imdbRating: '5.6' }
        ]
      }
    ]
  },
  {
    id: 'halloween',
    title: 'Halloween (Michael Myers)',
    category: 'Terror',
    description: 'El clásico inmortal de John Carpenter y la trilogía moderna secuela directa con Laurie Strode.',
    coverImdbId: 'tt0077651',
    genres: ['Terror', 'Thriller'],
    popularityRank: 36,
    subLevels: [
      {
        id: 'hal-timeline',
        title: 'Línea Canon (1978 + Trilogía Moderna)',
        subtitle: 'Jamie Lee Curtis vs. Michael Myers',
        entries: [
          { order: 1, imdbId: 'tt0077651', title: 'Halloween (1978)', year: '1978', imdbRating: '7.7' },
          { order: 2, imdbId: 'tt1502407', title: 'Halloween (2018)', year: '2018', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt10665338', title: 'Halloween Kills', year: '2021', imdbRating: '5.5' },
          { order: 4, imdbId: 'tt10665342', title: 'Halloween Ends', year: '2022', imdbRating: '5.0' }
        ]
      }
    ]
  },
  {
    id: 'insidious',
    title: 'La Noche del Demonio (Insidious)',
    category: 'Terror',
    description: 'El Más Allá, la familia Lambert y la médium Elise Rainier en las cinco entregas de terror sobrenatural.',
    coverImdbId: 'tt1591095',
    genres: ['Terror', 'Misterio', 'Thriller'],
    popularityRank: 43,
    subLevels: [
      {
        id: 'ins-lambert',
        title: 'Saga Familia Lambert',
        subtitle: 'Capítulos 1, 2 y La Puerta Roja',
        entries: [
          { order: 1, imdbId: 'tt1591095', title: 'La Noche del Demonio (Insidious)', year: '2010', imdbRating: '6.8' },
          { order: 2, imdbId: 'tt2226417', title: 'La Noche del Demonio: Capítulo 2', year: '2013', imdbRating: '6.5' },
          { order: 3, imdbId: 'tt13405778', title: 'La Noche del Demonio: La Puerta Roja', year: '2023', imdbRating: '5.5' }
        ]
      },
      {
        id: 'ins-prequels',
        title: 'Precuelas de Elise Rainier',
        subtitle: 'Capítulos 3 y 4',
        entries: [
          { order: 1, imdbId: 'tt3195644', title: 'La Noche del Demonio: Capítulo 3', year: '2015', imdbRating: '6.1' },
          { order: 2, imdbId: 'tt5726086', title: 'La Noche del Demonio: La Última Llave', year: '2018', imdbRating: '5.7' }
        ]
      }
    ]
  },
  {
    id: 'resident-evil',
    title: 'Resident Evil (Saga Live-Action)',
    category: 'Terror',
    description: 'Alice contra la Corporación Umbrella y el apocalipsis del Virus-T en las seis películas originales.',
    coverImdbId: 'tt0120804',
    genres: ['Acción', 'Terror', 'Ciencia Ficción'],
    popularityRank: 39,
    subLevels: [
      {
        id: 're-first',
        title: 'Trilogía Inicial (Raccoon City y Extinción)',
        subtitle: 'Milla Jovovich (2002–2007)',
        entries: [
          { order: 1, imdbId: 'tt0120804', title: 'Resident Evil: El Huésped Maldito', year: '2002', imdbRating: '6.6' },
          { order: 2, imdbId: 'tt0318627', title: 'Resident Evil 2: Apocalipsis', year: '2004', imdbRating: '6.1' },
          { order: 3, imdbId: 'tt0432021', title: 'Resident Evil 3: La Extinción', year: '2007', imdbRating: '6.2' }
        ]
      },
      {
        id: 're-second',
        title: 'Tramo Final (Entregas 4–6)',
        subtitle: 'Ultratumba hasta El Capítulo Final',
        entries: [
          { order: 4, imdbId: 'tt1220634', title: 'Resident Evil 4: La Resurrección', year: '2010', imdbRating: '5.8' },
          { order: 5, imdbId: 'tt1855325', title: 'Resident Evil 5: La Venganza', year: '2012', imdbRating: '5.3' },
          { order: 6, imdbId: 'tt2592614', title: 'Resident Evil: El Capítulo Final', year: '2016', imdbRating: '5.5' }
        ]
      }
    ]
  },
  {
    id: 'twilight',
    title: 'La Saga Crepúsculo (Twilight)',
    category: 'Fantasía',
    description: 'La historia completa de Bella Swan, Edward Cullen y Jacob Black en cinco películas.',
    coverImdbId: 'tt1099212',
    genres: ['Fantasía', 'Romance', 'Drama'],
    popularityRank: 27,
    subLevels: [
      {
        id: 'twilight-all',
        title: 'Saga Completa (5 Entregas)',
        subtitle: 'De Forks hasta Amanecer Parte 2',
        entries: [
          { order: 1, imdbId: 'tt1099212', title: 'Crepúsculo', year: '2008', imdbRating: '5.3' },
          { order: 2, imdbId: 'tt1259571', title: 'Luna Nueva', year: '2009', imdbRating: '4.8' },
          { order: 3, imdbId: 'tt1325004', title: 'Eclipse', year: '2010', imdbRating: '5.1' },
          { order: 4, imdbId: 'tt1324999', title: 'Amanecer — Parte 1', year: '2011', imdbRating: '4.9' },
          { order: 5, imdbId: 'tt1673434', title: 'Amanecer — Parte 2', year: '2012', imdbRating: '5.6' }
        ]
      }
    ]
  }
];

export function countSagaEntries(saga: MovieSaga): number {
  return saga.subLevels.reduce((sum, lvl) => sum + lvl.entries.length, 0);
}

/**
 * Computes the saga's IMDb Prestige Score: averages the primary sub-level & overall ratings
 * cleanly so iconic top-rated trilogies & universes rank authentically at the top.
 */
export function getSagaAverageRating(saga: MovieSaga): number {
  const allRatings: number[] = [];
  for (const lvl of saga.subLevels) {
    for (const entry of lvl.entries) {
      const n = parseFloat(entry.imdbRating);
      if (Number.isFinite(n) && n > 0) allRatings.push(n);
    }
  }
  if (allRatings.length === 0) return 7.0;
  const avg = allRatings.reduce((a, b) => a + b, 0) / allRatings.length;
  return Number(avg.toFixed(1));
}

export function getSagaPeakRating(saga: MovieSaga): number {
  let max = 0;
  for (const lvl of saga.subLevels) {
    for (const entry of lvl.entries) {
      const n = parseFloat(entry.imdbRating);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max || 7.0;
}

export function sortSagas(sagas: MovieSaga[], mode: SagaSortMode): MovieSaga[] {
  return [...sagas].sort((a, b) => {
    if (mode === 'popular') {
      return a.popularityRank - b.popularityRank;
    }
    if (mode === 'count') {
      const diff = countSagaEntries(b) - countSagaEntries(a);
      if (diff !== 0) return diff;
      return getSagaAverageRating(b) - getSagaAverageRating(a);
    }
    // Default 'imdb': real IMDb average rating descending, tie-broken by peak rating & popularity
    const avgDiff = getSagaAverageRating(b) - getSagaAverageRating(a);
    if (Math.abs(avgDiff) > 0.05) return avgDiff;
    const peakDiff = getSagaPeakRating(b) - getSagaPeakRating(a);
    if (Math.abs(peakDiff) > 0.05) return peakDiff;
    return a.popularityRank - b.popularityRank;
  });
}

// Default exported list pre-sorted by real IMDb Ranking (highest rated sagas first!)
export const MOVIE_SAGAS: MovieSaga[] = sortSagas(RAW_MOVIE_SAGAS, 'imdb');

export function sagaEntryToMediaItem(saga: MovieSaga, entry: SagaMovieEntry): MediaItem {
  const mediaType: 'movie' | 'series' = entry.type === 'series' ? 'series' : 'movie';
  return {
    imdbId: entry.imdbId,
    title: entry.title,
    type: mediaType,
    year: entry.year,
    imdbRating: entry.imdbRating,
    genres: saga.genres,
    runtime: mediaType === 'series' ? '50m / ep' : '2h 15m',
    synopsis: `Entrega #${entry.order} dentro de la saga ${saga.title}. Lista para ver directamente en El Sitio con ficha completa de IMDb.`,
    cast: 'Reparto IMDb',
    posterUrl: `https://images.metahub.space/poster/medium/${entry.imdbId}/img`,
    backdropUrl: `https://images.metahub.space/background/medium/${entry.imdbId}/img`,
    accentTone: 'amber'
  };
}

export const CUSTOM_SAGAS_STORAGE_KEY = 'cinestream_custom_sagas_v1';

export function loadCustomSagas(): MovieSaga[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SAGAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is MovieSaga =>
        Boolean(s) &&
        typeof s.id === 'string' &&
        typeof s.title === 'string' &&
        typeof s.coverImdbId === 'string' &&
        Array.isArray(s.subLevels) &&
        s.subLevels.length > 0
    );
  } catch {
    return [];
  }
}

export function saveCustomSagas(sagas: MovieSaga[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_SAGAS_STORAGE_KEY, JSON.stringify(sagas));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeAllSagas(customSagas: MovieSaga[]): MovieSaga[] {
  if (!customSagas || customSagas.length === 0) return MOVIE_SAGAS;
  const seenIds = new Set<string>();
  const combined: MovieSaga[] = [];
  for (const saga of [...MOVIE_SAGAS, ...customSagas]) {
    if (!seenIds.has(saga.id)) {
      seenIds.add(saga.id);
      combined.push(saga);
    }
  }
  return sortSagas(combined, 'imdb');
}

