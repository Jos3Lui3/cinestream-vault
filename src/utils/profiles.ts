import { CustomList, WatchProgressEntry } from '../../server';

export interface LocalUserProfile {
  id: string;
  name: string;
  avatarColor: 'amber' | 'teal' | 'indigo' | 'rose' | 'emerald';
  isKidsMode: boolean;
  pinHash?: string; // Simple SHA-256 hex digest (or fallback hash) of 4-digit PIN
  watchProgress: Record<string, WatchProgressEntry>;
  watchedEpisodes: Record<string, string[]>;
  customLists: CustomList[];
  createdAt: string;
}

export interface ProfilesStoreState {
  activeProfileId: string;
  profiles: LocalUserProfile[];
}

const PROFILES_STORAGE_KEY = 'cinestream_profiles_v1';

export const PROFILE_AVATAR_STYLES: Record<
  LocalUserProfile['avatarColor'],
  { bg: string; text: string; ring: string; label: string }
> = {
  amber: {
    bg: 'bg-amber-500',
    text: 'text-slate-950',
    ring: 'ring-amber-400',
    label: 'Ámbar Cine'
  },
  teal: {
    bg: 'bg-teal-500',
    text: 'text-slate-950',
    ring: 'ring-teal-400',
    label: 'Turquesa'
  },
  indigo: {
    bg: 'bg-indigo-500',
    text: 'text-white',
    ring: 'ring-indigo-400',
    label: 'Índigo'
  },
  rose: {
    bg: 'bg-rose-500',
    text: 'text-white',
    ring: 'ring-rose-400',
    label: 'Carmesí'
  },
  emerald: {
    bg: 'bg-emerald-500',
    text: 'text-slate-950',
    ring: 'ring-emerald-400',
    label: 'Esmeralda'
  }
};

export async function hashProfilePin(pin: string): Promise<string> {
  const normalized = pin.trim();
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(`cinestream-profile-pin-v1:${normalized}`);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if SubtleCrypto unavailable on non-HTTPS LAN
  }
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

export function loadProfilesStore(seed: {
  displayName: string;
  watchProgress: Record<string, WatchProgressEntry>;
  watchedEpisodes: Record<string, string[]>;
  customLists: CustomList[];
}): ProfilesStoreState {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProfilesStoreState;
      if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        const hasActive = parsed.profiles.some(p => p.id === parsed.activeProfileId);
        return {
          activeProfileId: hasActive ? parsed.activeProfileId : parsed.profiles[0].id,
          profiles: parsed.profiles
        };
      }
    }
  } catch {
    // Ignore storage error
  }

  const primary: LocalUserProfile = {
    id: 'profile-main',
    name: seed.displayName || 'Principal',
    avatarColor: 'amber',
    isKidsMode: false,
    watchProgress: seed.watchProgress || {},
    watchedEpisodes: seed.watchedEpisodes || {},
    customLists: seed.customLists || [],
    createdAt: new Date().toISOString()
  };

  return {
    activeProfileId: primary.id,
    profiles: [primary]
  };
}

export function saveProfilesStore(state: ProfilesStoreState): void {
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function createKidSafeDefaultLists(): CustomList[] {
  return [
    {
      id: `list-kids-${Date.now()}`,
      name: 'Favoritos Familiares',
      description: 'Películas y series aptas para ver en familia',
      iconName: 'star',
      itemIds: [],
      updatedAt: new Date().toISOString()
    }
  ];
}

export function isItemAllowedInKidsMode(genres: string[], contentRating?: string): boolean {
  const restrictedGenres = new Set(['terror', 'horror', 'crimen', 'crime']);
  if (genres.some(g => restrictedGenres.has(g.toLowerCase()))) {
    return false;
  }
  if (contentRating) {
    const ratingUpper = contentRating.toUpperCase();
    if (ratingUpper === 'R' || ratingUpper === 'TV-MA' || ratingUpper === 'NC-17' || ratingUpper === '+18') {
      return false;
    }
  }
  return true;
}
