import type { SportsChannel } from '../types/iptv';

export const SPORT_BACKDROPS: Record<SportsChannel['backdropKey'], string> = {
  football: '/src/assets/images/stadium_football_night_1798473451762.jpg',
  basketball: '/src/assets/images/basketball_arena_court_1798473452931.jpg',
  motorsport: '/src/assets/images/motorsport_circuit_apex_1798473454411.jpg',
  tennis: '/src/assets/images/tennis_clay_stadium_1798473454541.jpg',
};

export const COUNTRY_FLAGS: Record<string, string> = {
  FR: 'FR',
  US: 'US',
  GB: 'GB',
  ES: 'ES',
  DE: 'DE',
  IT: 'IT',
  BR: 'BR',
  MA: 'MA',
  QA: 'QA',
  JP: 'JP',
  CA: 'CA',
  INT: 'INT',
};
