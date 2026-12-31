/**
 * Xtream Codes anti-403 User-Agent rotation and resilient request helper.
 * Many XtreamUI / XUI.ONE / Cloudflare IPTV panels block Android's default
 * "Dalvik/2.1.0" or Node's "node" User-Agent with HTTP 403 Forbidden.
 */

export type XtreamUserAgentPreset =
  | 'auto'
  | 'smarters'
  | 'tivimate'
  | 'vlc'
  | 'chrome';

export const XTREAM_UA_PRESETS: Record<
  Exclude<XtreamUserAgentPreset, 'auto'>,
  { label: string; userAgent: string; hint: string }
> = {
  smarters: {
    label: 'IPTV Smarters Pro',
    userAgent: 'IPTVSmartersPro',
    hint: 'Compatible avec la grande majorité des panneaux XtreamUI / XUI.ONE.',
  },
  tivimate: {
    label: 'TiviMate Android TV',
    userAgent: 'TiviMate/4.7.0 (Linux; Android 11)',
    hint: 'Idéal si votre fournisseur attend un lecteur Android TV.',
  },
  vlc: {
    label: 'VLC Media Player',
    userAgent: 'VLC/3.0.20 LibVLC/3.0.20',
    hint: 'Recommandé pour certains flux MPEG-TS et serveurs stricts.',
  },
  chrome: {
    label: 'Chrome Fire TV',
    userAgent:
      'Mozilla/5.0 (Linux; Android 11; AFTMM) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    hint: 'Utile derrière Cloudflare ou un pare-feu web standard.',
  },
};

export const DEFAULT_XTREAM_USER_AGENT = XTREAM_UA_PRESETS.smarters.userAgent;

export const XTREAM_FALLBACK_USER_AGENTS: string[] = [
  XTREAM_UA_PRESETS.smarters.userAgent,
  XTREAM_UA_PRESETS.tivimate.userAgent,
  XTREAM_UA_PRESETS.vlc.userAgent,
  'XCIPTV',
  'IPTV Smarters Pro',
  'IPTVSmartersPlayer',
  'Lavf/58.76.100',
  XTREAM_UA_PRESETS.chrome.userAgent,
];

const workingUaByOrigin = new Map<string, string>();

export function getOriginKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function rememberWorkingXtreamUserAgent(url: string, userAgent: string): void {
  if (!userAgent) return;
  const key = getOriginKey(url);
  if (workingUaByOrigin.size > 100) workingUaByOrigin.clear();
  workingUaByOrigin.set(key, userAgent);
}

export function getPreferredXtreamUserAgent(
  url?: string,
  preset: XtreamUserAgentPreset = 'auto'
): string {
  if (preset !== 'auto' && XTREAM_UA_PRESETS[preset]) {
    return XTREAM_UA_PRESETS[preset].userAgent;
  }
  if (url) {
    const remembered = workingUaByOrigin.get(getOriginKey(url));
    if (remembered) return remembered;
  }
  return DEFAULT_XTREAM_USER_AGENT;
}

export function buildXtreamUserAgentOrder(
  url: string,
  preset: XtreamUserAgentPreset = 'auto'
): string[] {
  const ordered: string[] = [];
  const pushUnique = (ua?: string) => {
    if (ua && !ordered.includes(ua)) ordered.push(ua);
  };

  if (preset !== 'auto' && XTREAM_UA_PRESETS[preset]) {
    pushUnique(XTREAM_UA_PRESETS[preset].userAgent);
  }
  const remembered = workingUaByOrigin.get(getOriginKey(url));
  pushUnique(remembered);

  for (const ua of XTREAM_FALLBACK_USER_AGENTS) {
    pushUnique(ua);
  }
  return ordered;
}

export function buildXtreamHeaders(userAgent: string): Record<string, string> {
  // Minimal headers matching real IPTV apps (IPTV Smarters / TiviMate / VLC).
  // Avoids Connection: close and synthetic browser headers that trigger Cloudflare/WAF 403.
  return {
    'User-Agent': userAgent,
    Accept: '*/*',
  };
}

export function buildXtreamPanelApiUrl(baseUrl: string, username: string, password: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/panel_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
}

export function buildXtreamM3uFallbackUrls(
  baseUrl: string,
  username: string,
  password: string
): string[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const u = encodeURIComponent(username);
  const p = encodeURIComponent(password);
  return [
    `${cleanBase}/get.php?username=${u}&password=${p}&type=m3u_plus&output=m3u8`,
    `${cleanBase}/get.php?username=${u}&password=${p}&type=m3u_plus&output=ts`,
    `${cleanBase}/get.php?username=${u}&password=${p}&type=m3u&output=m3u8`,
  ];
}

/**
 * Computes alternative base URL variants if an HTTP server on default port 80
 * refuses HTTP (403) and expects HTTPS.
 */
export function buildProtocolFallbackUrls(url: string): string[] {
  const list = [url];
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' && (!parsed.port || parsed.port === '80')) {
      const httpsUrl = new URL(url);
      httpsUrl.protocol = 'https:';
      list.push(httpsUrl.toString());
    }
  } catch {
    // Keep original URL only
  }
  return list;
}

export interface XtreamHttpResponseLike {
  status: number;
  data: unknown;
}

/**
 * Executes a single Xtream HTTP request with automatic User-Agent rotation
 * (and optional http -> https fallback on default port) when the provider returns HTTP 403.
 */
export async function executeWithXtreamAnti403(
  url: string,
  requester: (targetUrl: string, headers: Record<string, string>) => Promise<XtreamHttpResponseLike>,
  preset: XtreamUserAgentPreset = 'auto',
  /** False for the backup addresses: dozens of refused logins in a row can get the home connection banned */
  tryAllAgents = true
): Promise<{ response: XtreamHttpResponseLike; usedUserAgent: string; usedUrl: string }> {
  const userAgents = buildXtreamUserAgentOrder(url, preset).slice(0, tryAllAgents ? undefined : 1);
  const candidateUrls = tryAllAgents ? buildProtocolFallbackUrls(url) : [url];

  let lastResponse: XtreamHttpResponseLike = { status: 0, data: null };
  let lastUa = userAgents[0] || DEFAULT_XTREAM_USER_AGENT;
  let lastUrl = url;

  for (const targetUrl of candidateUrls) {
    for (const ua of userAgents) {
      lastUa = ua;
      lastUrl = targetUrl;
      const response = await requester(targetUrl, buildXtreamHeaders(ua));
      lastResponse = response;

      if (response.status >= 200 && response.status < 300) {
        rememberWorkingXtreamUserAgent(targetUrl, ua);
        rememberWorkingXtreamUserAgent(url, ua);
        return { response, usedUserAgent: ua, usedUrl: targetUrl };
      }

      // 403 / 406 / 451 are classic WAF / User-Agent / bot blocks -> try next UA
      if (response.status === 403 || response.status === 406 || response.status === 451) {
        continue;
      }

      // For 401 (bad credentials), 404, 5xx -> stop rotating UAs for this URL
      return { response, usedUserAgent: ua, usedUrl: targetUrl };
    }
  }

  return { response: lastResponse, usedUserAgent: lastUa, usedUrl: lastUrl };
}
