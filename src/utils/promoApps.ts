import { isSafeLogoDataUrl } from './channelBranding';

export interface PromoAppItem {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  url: string;
  accentColor: string;
  logoDataUrl?: string;
  enabled: boolean;
}

export interface PromoShowcaseConfig {
  enabled: boolean;
  sectionTitle: string;
  apps: PromoAppItem[];
}

export const PROMO_SHOWCASE_STORAGE_KEY = 'xalam_promo_showcase_v1';

export const PROMO_ACCENT_SWATCHES = [
  '#2563EB',
  '#10B981',
  '#D97706',
  '#D9381E',
  '#7C3AED',
  '#0891B2',
];

export const DEFAULT_PROMO_APPS: PromoAppItem[] = [
  {
    id: 'semetrique',
    name: 'Semetrique',
    badge: 'Application',
    tagline: 'Découvrez Semetrique, votre compagnon digital rapide et intuitif au quotidien.',
    url: '',
    accentColor: '#2563EB',
    enabled: true,
  },
  {
    id: 'olio',
    name: 'Olio',
    badge: 'Application',
    tagline: 'Explorez Olio, conçu pour vous offrir une expérience simple, fluide et moderne.',
    url: '',
    accentColor: '#10B981',
    enabled: true,
  },
  {
    id: 'ovalko',
    name: 'Ovalko',
    badge: 'Application',
    tagline: 'Essayez Ovalko et profitez de nos derniers services sur mobile, Web et TV.',
    url: '',
    accentColor: '#D97706',
    enabled: true,
  },
];

export const DEFAULT_PROMO_SHOWCASE: PromoShowcaseConfig = {
  enabled: true,
  sectionTitle: 'Découvrez nos autres applications',
  apps: DEFAULT_PROMO_APPS,
};

export function isSafePromoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getPromoMonogram(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9\s]/g, '');
  if (!cleaned) return 'AP';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function normalizePromoShowcase(raw: unknown): PromoShowcaseConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PROMO_SHOWCASE,
      apps: DEFAULT_PROMO_APPS.map((a) => ({ ...a })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const sectionTitle =
    typeof obj.sectionTitle === 'string' && obj.sectionTitle.trim().length > 0
      ? obj.sectionTitle.trim().slice(0, 80)
      : DEFAULT_PROMO_SHOWCASE.sectionTitle;

  const rawApps = Array.isArray(obj.apps) ? obj.apps : DEFAULT_PROMO_APPS;
  const apps: PromoAppItem[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawApps.length && apps.length < 8; i++) {
    const item = rawApps[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 40) : '';
    if (!name) continue;
    const baseId =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim().slice(0, 40)
        : `app_${i + 1}`;
    const id = seenIds.has(baseId) ? `${baseId}_${i + 1}` : baseId;
    seenIds.add(id);

    const urlRaw = typeof rec.url === 'string' ? rec.url.trim().slice(0, 300) : '';
    const accentRaw =
      typeof rec.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rec.accentColor.trim())
        ? rec.accentColor.trim()
        : PROMO_ACCENT_SWATCHES[apps.length % PROMO_ACCENT_SWATCHES.length];

    apps.push({
      id,
      name,
      badge:
        typeof rec.badge === 'string' && rec.badge.trim().length > 0
          ? rec.badge.trim().slice(0, 24)
          : 'Application',
      tagline:
        typeof rec.tagline === 'string'
          ? rec.tagline.trim().slice(0, 140)
          : '',
      url: isSafePromoUrl(urlRaw) ? urlRaw : '',
      accentColor: accentRaw,
      logoDataUrl:
        typeof rec.logoDataUrl === 'string' && isSafeLogoDataUrl(rec.logoDataUrl)
          ? rec.logoDataUrl
          : undefined,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
    });
  }

  return {
    enabled,
    sectionTitle,
    apps: apps.length > 0 ? apps : DEFAULT_PROMO_APPS.map((a) => ({ ...a })),
  };
}
