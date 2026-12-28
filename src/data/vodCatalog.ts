import type { VodMovieItem, VodSeriesItem } from '../types/iptv';

const MUX_HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const TEARS_OF_STEEL_HLS = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';
const SINTEL_HLS = 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8';

export const FREE_VOD_MOVIES: VodMovieItem[] = [
  {
    id: 'vod-tears-of-steel',
    title: 'Tears of Steel (Version 4K)',
    categoryName: 'Science-Fiction',
    year: '2012',
    durationMinutes: 12,
    rating: '',
    quality: '1080p',
    language: 'VO / Multi',
    synopsis: 'Dans un Amsterdam futuriste, une équipe de guerriers et de scientifiques tente de sauver le monde d’une menace cybernétique. Production libre Blender Foundation.',
    streamUrl: TEARS_OF_STEEL_HLS,
    backdropKey: 'motorsport',
    sourceId: 'builtin-vod',
    sourceName: 'VOD Libre & Ouverte',
    isFreePublic: true,
  },
  {
    id: 'vod-sintel',
    title: 'Sintel — La Quête du Dragon',
    categoryName: 'Animation & Aventure',
    year: '2010',
    durationMinutes: 15,
    rating: '',
    quality: '1080p',
    language: 'VOSTFR',
    synopsis: 'Une jeune guerrière solitaire parcourt des contrées glacées à la recherche d’un jeune dragon qu’elle avait recueilli. Film d’animation libre en haute définition.',
    streamUrl: SINTEL_HLS,
    backdropKey: 'tennis',
    sourceId: 'builtin-vod',
    sourceName: 'VOD Libre & Ouverte',
    isFreePublic: true,
  },
  {
    id: 'vod-big-buck-bunny',
    title: 'Big Buck Bunny — Édition HD',
    categoryName: 'Jeunesse & Famille',
    year: '2008',
    durationMinutes: 10,
    rating: '',
    quality: '1080p',
    language: 'Sans dialogue',
    synopsis: 'Un grand lapin paisible décide de donner une leçon mémorable à trois rongeurs espiègles dans la forêt. Classique d’animation libre.',
    streamUrl: MUX_HLS,
    backdropKey: 'football',
    sourceId: 'builtin-vod',
    sourceName: 'VOD Libre & Ouverte',
    isFreePublic: true,
  },
];

export const FREE_VOD_SERIES: VodSeriesItem[] = [];
