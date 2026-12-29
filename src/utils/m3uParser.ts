import type { SportCategory, SportsChannel, TvCategory } from '../types/iptv';
import { deduplicateChannels } from './iptvFeatures';
import { sanitizeSafeMediaUrl } from './urlSecurity';

const SPORT_KEYWORDS: Array<{ sport: Exclude<SportCategory, 'Tous'>; pattern: RegExp }> = [
  { sport: 'Football', pattern: /(football|soccer|fifa|uefa|ligue\s*1|premier\s*league|calcio|bundesliga|real madrid|barca|sevilla|psg|\bfoot\b|\bliga\b|\bgol\b|golazo|arryadia|alkass)/i },
  { sport: 'Basketball', pattern: /(basketball|basket|euroleague|\bnba\b|\bwnba\b|hoops|\bfiba\b|draftkings)/i },
  { sport: 'Tennis', pattern: /(tennis|roland|wimbledon|\batp\b|\bwta\b|\bitf\b|grand slam|padel)/i },
  { sport: 'Sports Mécaniques', pattern: /(motorsport|motogp|formula|\bf1\b|racing|nascar|rally|\bwrc\b|indycar|drift|speedway)/i },
  { sport: 'Combat', pattern: /(\bufc\b|\bmma\b|boxing|\bboxe\b|fight|combat|wrestling|\bwwe\b|kickboxing|bellator|judo)/i },
  { sport: 'Cyclisme', pattern: /(cycling|cyclisme|tour de france|\bvelo\b|\bvélo\b|\buci\b|\bbmx\b)/i },
  { sport: 'Extrême & Glisse', pattern: /(red bull|fuel\s*tv|fast\s*&?\s*fun|extreme|extrême|\bsurf\b|\bskate\b|\bski\b|snowboard|sailing|\bvoile\b|x games)/i },
];

const GENERAL_SPORTS_HINT = /(sport|sports|foot|football|soccer|basket|nba|tennis|f1|formula|moto|racing|rally|fight|ufc|mma|box|golf|rugby|hockey|nhl|nfl|mlb|olymp|fifa|uefa|espn|eurosport|bein|dazn|red bull|fuel|cycl|padel|volley|handball|athlet|arryadia|alkass|equipe|golazo|draftkings)/i;

const CATEGORY_PATTERNS: Array<{ category: Exclude<TvCategory, 'Tous'>; pattern: RegExp }> = [
  {
    category: 'Islamique',
    pattern: /(islam|islamic|islamique|quran|coran|sunnah|sunna|makkah|mecca|madinah|medina|iqraa|iqra|assadissa|al\s*majd|resalah|risalah|muslim|huda\s*tv|hidayah|peace\s*tv|mercy\s*tv|madani|azhari|mourid|touba\s*tv|lamp\s*fall|bichri|asfiyahi|ahlou\s*sunnah|a2i\s*religion|nidae\s*al\s*islam|noor\s*tv|afasy)/i,
  },
  { category: 'Sport', pattern: GENERAL_SPORTS_HINT },
  { category: 'Actualités', pattern: /(news|info|actualit|france\s*24|euronews|africanews|africa\s*24|cnews|bfm|lci|24\s*horas|al\s*jazeera|bbc\s*news|cnn|dw\s*english|bloomberg|sky\s*news|abc\s*news|3catinfo)/i },
  { category: 'Cinéma & Séries', pattern: /(movie|film|cin[ée]ma|cin[ée]|thriller|series|s[ée]ries|amc|artflix|rakuten|western|emotion|drama|action\s*tv|hollywood)/i },
  { category: 'Documentaires', pattern: /(docu|documentary|documentaire|dokusat|science|history|histoire|nature|nat\s*geo|discovery|nasa|arte|court\s*tv|savoir|voyage|curiosity)/i },
  { category: 'Musique', pattern: /(music|musique|mtv|trace|deluxe|clubbing|radio|hits|concert|70-80|opera|jazz|hip\s*hop|vevo)/i },
  { category: 'Jeunesse', pattern: /(kids|jeunesse|enfant|cartoon|baby|disney|nickelodeon|boing|gulli|canal\s*j|brat\s*tv|animation|junior|toons)/i },
];

const COUNTRY_PATTERNS: Array<{ country: string; code: string; pattern: RegExp }> = [
  { country: 'Sénégal', code: 'SN', pattern: /\b(sn|senegal|sénégal|dakar|rts\s*1|tfm|2stv|sentv|walf|a2i|gms tv|seneweb|louga|senjeunes|touba|lamp fall|ahlou sunnah)\b|\.sn\b/i },
  { country: 'Côte d’Ivoire', code: 'CI', pattern: /\b(ci|ivoire|ivory coast|abidjan|rti\s*1|rti\s*2|nci|lifetv|afroculture)\b|\.ci\b/i },
  { country: 'Cameroun', code: 'CM', pattern: /\b(cm|cameroon|cameroun|crtv|cam\s*10|equinoxe|canal\s*2)\b|\.cm\b/i },
  { country: 'Maroc', code: 'MA', pattern: /\b(ma|morocco|maroc|arryadia|snrt|medi1|chada|2m|mbc\s*5|assadissa)\b|\.ma\b/i },
  { country: 'Tunisie', code: 'TN', pattern: /\b(tn|tunisia|tunisie|watania|mosaique|nessma|zitouna)\b|\.tn\b/i },
  { country: 'Algérie', code: 'DZ', pattern: /\b(dz|algeria|algérie|al24|entv|echorouk|ennahar)\b|\.dz\b/i },
  { country: 'Burkina Faso', code: 'BF', pattern: /\b(bf|burkina|rtb)\b|\.bf\b/i },
  { country: 'Mali', code: 'ML', pattern: /\b(ml|mali|ortm|africable|tm1)\b|\.ml\b/i },
  { country: 'Guinée', code: 'GN', pattern: /\b(gn|guinea|guinée|rtg|espace tv|cis tv)\b|\.gn\b/i },
  { country: 'Gabon', code: 'GA', pattern: /\b(ga|gabon|gabon\s*24|rtg\s*1)\b|\.ga\b/i },
  { country: 'Togo', code: 'TG', pattern: /\b(tg|togo|tvt|new world)\b|\.tg\b/i },
  { country: 'Bénin', code: 'BJ', pattern: /\b(bj|benin|bénin|ortb|bb24)\b|\.bj\b/i },
  { country: 'RD Congo', code: 'CD', pattern: /\b(cd|congo|kinshasa|rtnc|lollywood)\b|\.cd\b/i },
  { country: 'Nigeria', code: 'NG', pattern: /\b(ng|nigeria|lagos|fortis tv|channels tv)\b|\.ng\b/i },
  { country: 'France', code: 'FR', pattern: /\b(fr|france|français|lequipe|l'équipe|canal|rmc|tf1|france\s*24|france tv|cnews|cannes|africa\s*24|figaro|pluto tv)\b|\.fr\b/i },
  { country: 'Belgique', code: 'BE', pattern: /\b(be|belgium|belgique|rtbf|vrt|fun vision|bam-tv)\b|\.be\b/i },
  { country: 'Suisse', code: 'CH', pattern: /\b(ch|switzerland|suisse|rts|srf|3sat)\b|\.ch\b/i },
  { country: 'États-Unis', code: 'US', pattern: /\b(us|usa|united states|cbs|espn|fox|nbc|nba|nfl|mlb|nhl|amc|court tv|babyfirst|brat tv|30a|bellator|muslim network)\b|\.us\b/i },
  { country: 'Royaume-Uni', code: 'GB', pattern: /\b(uk|gb|united kingdom|bbc|sky sports|bt sport|tnt sports|itv|eurovision|motorsport|noor tv)\b|\.uk\b/i },
  { country: 'Espagne', code: 'ES', pattern: /\b(es|spain|espagne|espana|real madrid|sevilla|barca|teledeporte|rtve|24 horas|movistar|3cat)\b|\.es\b/i },
  { country: 'Allemagne', code: 'DE', pattern: /\b(de|germany|allemagne|deutschland|sport1|ard|zdf|dw|dokusat|deluxe music)\b|\.de\b/i },
  { country: 'Italie', code: 'IT', pattern: /\b(it|italy|italie|italia|rai|sportitalia|supertennis|7 gold|70-80)\b|\.it\b/i },
  { country: 'Pays-Bas', code: 'NL', pattern: /\b(nl|netherlands|pays-bas|docubox|fast&funbox)\b|\.nl\b/i },
  { country: 'Portugal', code: 'PT', pattern: /\b(pt|portugal|fuel tv|kuriakos)\b|\.pt\b/i },
  { country: 'Danemark', code: 'DK', pattern: /\b(dk|denmark|danemark|brondby)\b|\.dk\b/i },
  { country: 'Australie', code: 'AU', pattern: /\b(au|australia|australie|abc news|fox sports news|cricket gold)\b|\.au\b/i },
  { country: 'Brésil', code: 'BR', pattern: /\b(br|brazil|brésil|brasil|band|globo|aratu|adrenalina)\b|\.br\b/i },
  { country: 'Argentine', code: 'AR', pattern: /\b(ar|argentina|argentine|showsport)\b|\.ar\b/i },
  { country: 'Mexique', code: 'MX', pattern: /\b(mx|mexico|mexique|azteca|adn\s*40)\b|\.mx\b/i },
  { country: 'Pérou', code: 'PE', pattern: /\b(pe|peru|pérou|bicolor)\b|\.pe\b/i },
  { country: 'Arabie Saoudite', code: 'SA', pattern: /\b(sa|saudi|saoudite|arabie|makkah|mecca|madinah|medina|mecque|médine|al resalah|iqraa|nidae al islam)\b|\.sa\b/i },
  { country: 'Qatar', code: 'QA', pattern: /\b(qa|qatar|alkass|al kass|bein|al jazeera|al rayyan)\b|\.qa\b/i },
  { country: 'Émirats Arabes Unis', code: 'AE', pattern: /\b(ae|uae|dubai|emirates|sharjah|cnbc arabiya|mbc persia)\b|\.ae\b/i },
  { country: 'Bahreïn', code: 'BH', pattern: /\b(bh|bahrain|bahreïn)\b|\.bh\b/i },
  { country: 'Égypte', code: 'EG', pattern: /\b(eg|egypt|égypte|huda tv|azhari)\b|\.eg\b/i },
  { country: 'Pakistan', code: 'PK', pattern: /\b(pk|pakistan|madani)\b|\.pk\b/i },
  { country: 'Turquie', code: 'TR', pattern: /\b(tr|turkey|turquie|turkiye|trt|24 tv)\b|\.tr\b/i },
  { country: 'Japon', code: 'JP', pattern: /\b(jp|japan|japon|nhk|j sports|weathernews)\b|\.jp\b/i },
  { country: 'Corée du Sud', code: 'KR', pattern: /\b(kr|korea|corée|arirang|ebs)\b|\.kr\b/i },
  { country: 'Canada', code: 'CA', pattern: /\b(ca|canada|qc|quebec|québec|tsn|rds|sportsnet|tva|noovo|lcn|ici\s*rdi|radio-canada|cbc|48 hours ca)\b|\.ca\b/i },
];

export function classifyTvCategory(text: string, hintCategory?: Exclude<TvCategory, 'Tous'>): Exclude<TvCategory, 'Tous'> {
  if (hintCategory) return hintCategory;
  for (const item of CATEGORY_PATTERNS) {
    if (item.pattern.test(text)) {
      return item.category;
    }
  }
  return 'Divertissement';
}

export function classifySport(text: string): Exclude<SportCategory, 'Tous'> {
  for (const item of SPORT_KEYWORDS) {
    if (item.pattern.test(text)) {
      return item.sport;
    }
  }
  return 'Multisports';
}

export function classifyCountry(text: string, tvgCountry?: string): { country: string; code: string } {
  const probe = `${tvgCountry ?? ''} ${text}`;
  for (const item of COUNTRY_PATTERNS) {
    if (item.pattern.test(probe)) {
      return { country: item.country, code: item.code };
    }
  }
  return { country: 'International', code: 'INT' };
}

export function pickBackdropKey(
  category: Exclude<TvCategory, 'Tous'>,
  sport?: Exclude<SportCategory, 'Tous'>
): SportsChannel['backdropKey'] {
  if (category === 'Sport') {
    switch (sport) {
      case 'Basketball':
        return 'basketball';
      case 'Sports Mécaniques':
      case 'Cyclisme':
      case 'Extrême & Glisse':
        return 'motorsport';
      case 'Tennis':
        return 'tennis';
      default:
        return 'football';
    }
  }
  if (category === 'Cinéma & Séries' || category === 'Musique') return 'basketball';
  if (category === 'Documentaires' || category === 'Actualités') return 'motorsport';
  return 'tennis';
}

export function makeShortCode(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TV';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
}

function parseAttributes(extinfLine: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(extinfLine)) !== null) {
    attrs[match[1].toLowerCase()] = match[2].trim();
  }
  return attrs;
}

export interface ParseM3uOptions {
  sourceId: string;
  sourceName: string;
  sportsOnly?: boolean;
  defaultCategory?: Exclude<TvCategory, 'Tous'>;
  maxChannels?: number;
}

export function parseM3uPlaylist(content: string, options: ParseM3uOptions): SportsChannel[] {
  const lines = content.split(/\r?\n/);
  const channels: SportsChannel[] = [];
  const seenUrls = new Set<string>();
  const max = options.maxChannels ?? 250;

  let pendingMeta: {
    name: string;
    attrs: Record<string, string>;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attrs = parseAttributes(line);
      const commaIndex = line.lastIndexOf(',');
      const rawName = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : attrs['tvg-name'] || 'Chaîne TV';
      pendingMeta = {
        name: rawName || attrs['tvg-name'] || 'Chaîne TV',
        attrs,
      };
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const safeStreamUrl = sanitizeSafeMediaUrl(line);
    if (!safeStreamUrl || seenUrls.has(safeStreamUrl)) {
      pendingMeta = null;
      continue;
    }

    const meta = pendingMeta ?? { name: `Flux TV ${channels.length + 1}`, attrs: {} };
    pendingMeta = null;

    const groupTitle = meta.attrs['group-title'] || '';
    const combinedText = `${meta.name} ${groupTitle} ${meta.attrs['tvg-id'] || ''}`;

    if (options.sportsOnly && !GENERAL_SPORTS_HINT.test(combinedText)) {
      continue;
    }

    const category = options.sportsOnly
      ? 'Sport'
      : classifyTvCategory(combinedText, options.defaultCategory);
    const sport = category === 'Sport' ? classifySport(combinedText) : undefined;
    const { country, code } = classifyCountry(combinedText, meta.attrs['tvg-country']);
    const catchupDaysRaw = Number(meta.attrs['catchup-days'] || meta.attrs['tvg-rec'] || '0');
    const catchupDays = Number.isFinite(catchupDaysRaw) && catchupDaysRaw > 0 ? Math.min(catchupDaysRaw, 14) : 0;

    const qualityMatch = meta.name.match(/\b(4K|UHD|1080p|FHD|720p|HD)\b/i);
    let quality: SportsChannel['quality'] = 'HD';
    if (qualityMatch) {
      const token = qualityMatch[1].toUpperCase();
      if (token === '4K' || token === 'UHD') quality = '4K';
      else if (token === '1080P' || token === 'FHD') quality = '1080p';
      else if (token === '720P') quality = '720p';
    }

    seenUrls.add(safeStreamUrl);
    channels.push({
      id: `${options.sourceId}-${channels.length + 1}`,
      name: meta.name.replace(/\s*\(\d+p\)\s*/gi, '').replace(/\s*\[[^\]]+\]\s*/g, '').trim().slice(0, 80) || meta.name.slice(0, 80),
      shortCode: makeShortCode(meta.name),
      country,
      countryCode: code,
      category,
      sport,
      streamUrl: safeStreamUrl,
      logoUrl: sanitizeSafeMediaUrl(meta.attrs['tvg-logo']),
      backdropKey: pickBackdropKey(category, sport),
      quality,
      language: meta.attrs['tvg-language'] || 'Multi',
      isFreePublic: options.sourceId.startsWith('iptv-org'),
      catchupDays,
      catchupTemplate: meta.attrs['catchup-source'],
      tvgId: meta.attrs['tvg-id'] || undefined,
      groupTitle: groupTitle.trim() || undefined,
      sourceId: options.sourceId,
      sourceName: options.sourceName,
      status: 'untested',
      description: groupTitle ? `${groupTitle} — Importé depuis ${options.sourceName}` : `Flux importé depuis ${options.sourceName}`,
    });

    if (channels.length >= max) break;
  }

  return deduplicateChannels(channels);
}

export interface XtreamCredentials {
  serverUrl: string;
  username: string;
  password: string;
}

export function normalizeXtreamBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

export function buildXtreamLiveStreamUrl(
  creds: XtreamCredentials,
  streamId: string | number,
  ext: 'm3u8' | 'ts' = 'm3u8'
): string {
  const base = normalizeXtreamBaseUrl(creds.serverUrl);
  const u = encodeURIComponent(creds.username.trim());
  const p = encodeURIComponent(creds.password);
  return `${base}/live/${u}/${p}/${streamId}.${ext}`;
}

export function buildXtreamCatchupUrl(
  creds: XtreamCredentials,
  streamId: string | number,
  startDate: Date,
  durationMinutes: number
): string {
  const base = normalizeXtreamBaseUrl(creds.serverUrl);
  const u = encodeURIComponent(creds.username.trim());
  const p = encodeURIComponent(creds.password);
  const pad = (n: number) => String(n).padStart(2, '0');
  const startFormatted = `${startDate.getUTCFullYear()}-${pad(startDate.getUTCMonth() + 1)}-${pad(startDate.getUTCDate())}:${pad(startDate.getUTCHours())}-${pad(startDate.getUTCMinutes())}`;
  return `${base}/timeshift/${u}/${p}/${Math.max(1, Math.round(durationMinutes))}/${startFormatted}/${streamId}.m3u8`;
}
