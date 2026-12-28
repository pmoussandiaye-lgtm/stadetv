import type { EpgProgram, SportCategory, SportsChannel, TvCategory } from '../types/iptv';

export interface EpgTimelineMetrics {
  status: 'past' | 'live' | 'upcoming';
  progressPercent: number;
  remainingMinutes: number;
}

export function computeProgramMetrics(program: EpgProgram, now: Date = new Date()): EpgTimelineMetrics {
  const startMs = new Date(program.startIso).getTime();
  const endMs = new Date(program.endIso).getTime();
  const nowMs = now.getTime();

  if (nowMs < startMs) {
    return {
      status: 'upcoming',
      progressPercent: 0,
      remainingMinutes: Math.max(0, Math.round((endMs - startMs) / 60000)),
    };
  }

  if (nowMs >= endMs) {
    return {
      status: 'past',
      progressPercent: 100,
      remainingMinutes: 0,
    };
  }

  const total = Math.max(1, endMs - startMs);
  const elapsed = nowMs - startMs;
  return {
    status: 'live',
    progressPercent: Math.min(100, Math.max(0, Math.round((elapsed / total) * 100))),
    remainingMinutes: Math.max(1, Math.round((endMs - nowMs) / 60000)),
  };
}

export function formatHourMinute(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

interface EpgTemplateSlot {
  offsetHours: number;
  durationHours: number;
  title: string;
  competition: string;
  description: string;
  isLiveEvent: boolean;
}

const SPORT_EPG_TEMPLATES: Record<Exclude<SportCategory, 'Tous'>, EpgTemplateSlot[]> = {
  Football: [
    { offsetHours: -3, durationHours: 1.5, title: 'Avant-Match & Compo Officielle', competition: 'Magazine Foot', description: 'Analyse tactique en bord terrain et échauffement des équipes.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Choc Européen : Paris SG vs Bayern Munich', competition: 'Affiche Internationale', description: 'Rencontre intégrale commentée en direct avec caméra tactique.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 1.5, title: 'L’After Stade : Débrief & Résumés', competition: 'Plateau Analyse', description: 'Tous les buts de la soirée, réactions d’entraîneurs et statistiques.', isLiveEvent: true },
    { offsetHours: 2, durationHours: 2, title: 'Classico Nocturne : Real Madrid vs Atlético', competition: 'Soirée Liga', description: 'Match intégral haute définition avec statistiques en direct.', isLiveEvent: true },
    { offsetHours: 4, durationHours: 2, title: 'Rétro Coupe du Monde : Finales de Légende', competition: 'Archives Foot', description: 'Les grands moments historiques du football mondial remasterisés.', isLiveEvent: false },
  ],
  Basketball: [
    { offsetHours: -3, durationHours: 1.5, title: 'Shootaround & News Parquet', competition: 'Actu Basket', description: 'Dernières infos effectifs, blessures et tendances playoffs.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2.5, title: 'Celtics vs Nuggets — Direct Parquet', competition: 'Ligue Majeure Basket', description: 'Duel au sommet entre deux prétendants au titre, diffusion intégrale.', isLiveEvent: true },
    { offsetHours: 1, durationHours: 1.5, title: 'Top 10 Dunks & Analyses Vidéo', competition: 'Highlight Show', description: 'Sélection des meilleures actions et décryptage défensif.', isLiveEvent: false },
    { offsetHours: 2.5, durationHours: 2.5, title: 'Monaco vs Real Madrid Basket', competition: 'EuroLeague', description: 'Rencontre européenne intense commentée depuis la salle.', isLiveEvent: true },
  ],
  Tennis: [
    { offsetHours: -3, durationHours: 2, title: 'Session Journée — Court Central', competition: 'Circuit ATP / WTA', description: 'Premier match du tableau principal sur terre battue.', isLiveEvent: true },
    { offsetHours: -1, durationHours: 2.5, title: 'Quart de Finale Messieurs — En Direct', competition: 'Masters 1000', description: 'Affiche phare du tournoi avec statistiques service et vitesse de balle.', isLiveEvent: true },
    { offsetHours: 1.5, durationHours: 1.5, title: 'Jeu, Set & Analyse', competition: 'Magazine Tennis', description: 'Entretiens joueurs et analyse vidéo des échanges décisifs.', isLiveEvent: false },
    { offsetHours: 3, durationHours: 2, title: 'Session Nocturne — Simple Dames', competition: 'Tournoi International', description: 'Match de gala en nocturne sous les projecteurs du central.', isLiveEvent: true },
  ],
  'Sports Mécaniques': [
    { offsetHours: -3, durationHours: 1.5, title: 'Essais Libres — Caméras Embarquées', competition: 'Championnat Grand Prix', description: 'Réglages aérodynamiques et télémétrie en piste.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Qualifications & Spéciales — En Direct', competition: 'Grand Prix / WRC', description: 'La lutte pour le chrono au millième de seconde.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 1.5, title: 'Paddock Live : Stratégies Pneumatiques', competition: 'Débrief Paddock', description: 'Interviews des pilotes dans la voie des stands.', isLiveEvent: true },
    { offsetHours: 2, durationHours: 2.5, title: 'Endurance GT — Course Sprint', competition: 'World GT Series', description: 'Départ lancé et relais en conditions nocturnes.', isLiveEvent: true },
  ],
  Combat: [
    { offsetHours: -3, durationHours: 1.5, title: 'Pesée Officielle & Face-à-Face', competition: 'Fight Week', description: 'Dernier face-off avant l’entrée dans la cage.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2.5, title: 'Carte Préliminaire — Direct Arène', competition: 'Soirée MMA & Boxe', description: 'Combats internationaux en 3 rounds avec ralentis haute vitesse.', isLiveEvent: true },
    { offsetHours: 1, durationHours: 2.5, title: 'Main Event : Championnat Poids Moyens', competition: 'Gala International', description: 'Combat principal en 5 rounds commenté en direct.', isLiveEvent: true },
    { offsetHours: 3.5, durationHours: 1.5, title: 'KO de l’Année — Compilation HD', competition: 'Spécial Combat', description: 'Les finitions les plus spectaculaires de la saison.', isLiveEvent: false },
  ],
  Cyclisme: [
    { offsetHours: -3, durationHours: 1.5, title: 'Départ Fictif & Profil de l’Étape', competition: 'WorldTour', description: 'Présentation des cols hors catégorie et favoris du jour.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2.5, title: 'Étape de Montagne — 60 derniers km', competition: 'Grand Tour', description: 'Ascension finale en direct avec écarts peloton/échappée.', isLiveEvent: true },
    { offsetHours: 1, durationHours: 1.5, title: 'Vélo Club : Podiums & Classements', competition: 'Magazine Cyclisme', description: 'Maillots distinctifs et réactions à chaud sur la ligne.', isLiveEvent: true },
    { offsetHours: 2.5, durationHours: 2, title: 'Classique Flandrienne — Rediffusion', competition: 'Classiques Pavées', description: 'Les secteurs pavés décisifs et le sprint final.', isLiveEvent: false },
  ],
  'Extrême & Glisse': [
    { offsetHours: -3, durationHours: 1.5, title: 'World Surf Tour — Séries Éliminatoires', competition: 'Surf Pro', description: 'Vagues tubulaires et notation en direct depuis la plage.', isLiveEvent: true },
    { offsetHours: -1.5, durationHours: 2, title: 'Freeride & Mountain Bike Rampage', competition: 'Action Sports Live', description: 'Descentes engagées et finales en caméra drone FPV.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 2, title: 'Voile Offshore — Direct Flotte', competition: 'Course au Large', description: 'Suivi cartographique et vacations satellites avec les skippers.', isLiveEvent: true },
    { offsetHours: 2.5, durationHours: 2, title: 'Sommets Sans Limite', competition: 'Films Aventure', description: 'Immersion avec les athlètes de haut niveau en haute montagne.', isLiveEvent: false },
  ],
  Multisports: [
    { offsetHours: -3, durationHours: 1.5, title: 'Journal des Sports du Monde', competition: 'Actu 24/7', description: 'Résultats omnisports, mercato et résumés internationaux.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Multiplex Sport — Direct International', competition: 'Grand Direct', description: 'Bascule instantanée sur les plus grands événements du moment.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 2, title: 'Athlétisme — Meeting Diamond Series', competition: 'Athlétisme International', description: 'Finales 100m, saut à la perche et relais 4x100m en direct.', isLiveEvent: true },
    { offsetHours: 2.5, durationHours: 2, title: 'Esprit Olympique : Portraits de Champions', competition: 'Magazine Omnisports', description: 'Préparation olympique et coulisses des fédérations.', isLiveEvent: false },
  ],
};

const CATEGORY_EPG_TEMPLATES: Record<Exclude<TvCategory, 'Tous' | 'Sport'>, EpgTemplateSlot[]> = {
  Actualités: [
    { offsetHours: -3, durationHours: 1.5, title: 'Le Journal International', competition: 'Info Continue', description: 'Toute l’actualité politique, économique et diplomatique en direct.', isLiveEvent: true },
    { offsetHours: -1.5, durationHours: 2, title: 'Édition Spéciale & Débat en Direct', competition: 'Grand Plateau', description: 'Correspondants sur le terrain, analyses géopolitiques et décryptages.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 1.5, title: 'Éco & Marchés Mondiaux', competition: 'Magazine Économie', description: 'Clôture des bourses, énergie, tech et grands enjeux industriels.', isLiveEvent: true },
    { offsetHours: 2, durationHours: 2, title: 'Le Soir en Direct — Journal Complet', competition: 'JT du Soir', description: 'Les titres majeurs de la journée et reportages grands formats.', isLiveEvent: true },
  ],
  'Cinéma & Séries': [
    { offsetHours: -3, durationHours: 2, title: 'Les Ombres du Pacifique (Film HD)', competition: 'Cinéma Classique', description: 'Long-métrage thriller remasterisé en haute définition.', isLiveEvent: false },
    { offsetHours: -1, durationHours: 2, title: 'L’Horizon de Minuit — Séance du Jour', competition: 'Cinéma / Action', description: 'Film complet sans interruption, version haute définition.', isLiveEvent: false },
    { offsetHours: 1, durationHours: 2, title: 'Les Maîtres du Western — Intégrale', competition: 'Cycle Cinéma', description: 'Sélection culte du septième art présentée en format cinéma.', isLiveEvent: false },
    { offsetHours: 3, durationHours: 2, title: 'Soirée Thriller — Double Programme', competition: 'Prime Cinéma', description: 'Deux longs-métrages à suspense enchaînés en nocturne.', isLiveEvent: false },
  ],
  Documentaires: [
    { offsetHours: -3, durationHours: 1.5, title: 'Océans Profonds : Territoires Inconnus', competition: 'Nature & Science', description: 'Expédition sous-marine à la rencontre de la faune abyssale.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Grandes Enquêtes : L’Énergie de Demain', competition: 'Documentaire Société', description: 'Reportage international sur les transitions technologiques.', isLiveEvent: false },
    { offsetHours: 0.5, durationHours: 1.5, title: 'Architectures du Monde', competition: 'Culture & Histoire', description: 'Les chantiers monumentaux qui ont façonné les métropoles.', isLiveEvent: false },
    { offsetHours: 2, durationHours: 2, title: 'Histoire Contemporaine : Archives Inédites', competition: 'Docu Histoire', description: 'Témoignages et images d’archives restaurées.', isLiveEvent: false },
  ],
  Divertissement: [
    { offsetHours: -3, durationHours: 1.5, title: 'Matinale Culture & Lifestyle', competition: 'Magazine TV', description: 'Rencontres artistes, sorties, gastronomie et reportages locaux.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Le Grand Talk en Direct', competition: 'Divertissement', description: 'Invités culture, chroniques et débats de société en plateau.', isLiveEvent: true },
    { offsetHours: 0.5, durationHours: 1.5, title: 'Voyages & Territoires', competition: 'Découverte', description: 'Escapades régionales et portraits de créateurs.', isLiveEvent: false },
    { offsetHours: 2, durationHours: 2, title: 'Soirée Spectacle & Variétés', competition: 'Prime Time', description: 'Émission de divertissement en direct et concerts.', isLiveEvent: true },
  ],
  Musique: [
    { offsetHours: -3, durationHours: 2, title: 'Morning Acoustic & Indie', competition: 'Playlist Non-Stop', description: 'Sélection musicale haute fidélité sans coupure.', isLiveEvent: false },
    { offsetHours: -1, durationHours: 2, title: 'Top Hits & Nouveautés Internationales', competition: 'Classement Live', description: 'Les clips du moment en haute définition stéréo.', isLiveEvent: true },
    { offsetHours: 1, durationHours: 2, title: 'Classics 80s / 90s / 2000s', competition: 'Rétro Musique', description: 'Les incontournables pop, rock et soul remasterisés.', isLiveEvent: false },
    { offsetHours: 3, durationHours: 2, title: 'Session Club & Live Concerts', competition: 'Nocturne Musique', description: 'Sets DJ et captations live en haute qualité.', isLiveEvent: true },
  ],
  Jeunesse: [
    { offsetHours: -3, durationHours: 1.5, title: 'Éveil & Comptines Animées', competition: 'Matin Kids', description: 'Programmes doux et éducatifs pour les plus jeunes.', isLiveEvent: false },
    { offsetHours: -1.5, durationHours: 2, title: 'Aventures Cartoon — Marathon', competition: 'Animation', description: 'Série d’épisodes d’animation pleins d’humour et d’action.', isLiveEvent: false },
    { offsetHours: 0.5, durationHours: 1.5, title: 'Découvertes & Petits Curieux', competition: 'Ludo-Éducatif', description: 'Sciences amusantes, animaux et bricolage créatif.', isLiveEvent: false },
    { offsetHours: 2, durationHours: 2, title: 'Ciné Famille — Dessin Animé du Soir', competition: 'Animation Famille', description: 'Long-métrage d’animation pour toute la famille.', isLiveEvent: false },
  ],
};

export function generateEpgForChannels(channels: SportsChannel[], referenceNow: Date = new Date()): EpgProgram[] {
  const anchor = new Date(referenceNow);
  anchor.setMinutes(0, 0, 0);
  const anchorMs = anchor.getTime();

  const programs: EpgProgram[] = [];
  for (let idx = 0; idx < channels.length; idx++) {
    const ch = channels[idx];
    const templates =
      ch.category === 'Sport'
        ? SPORT_EPG_TEMPLATES[ch.sport || 'Multisports'] || SPORT_EPG_TEMPLATES.Multisports
        : CATEGORY_EPG_TEMPLATES[ch.category] || CATEGORY_EPG_TEMPLATES.Divertissement;

    const staggerMs = (idx % 2) * 30 * 60 * 1000;

    templates.forEach((slot, sIdx) => {
      const startMs = anchorMs + slot.offsetHours * 3600000 - staggerMs;
      const endMs = startMs + slot.durationHours * 3600000;
      const isPast = endMs <= referenceNow.getTime();
      programs.push({
        id: `epg-${ch.id}-${sIdx}`,
        channelId: ch.id,
        title: slot.title,
        competition: slot.competition,
        category: ch.category,
        sport: ch.sport,
        description: slot.description,
        startIso: new Date(startMs).toISOString(),
        endIso: new Date(endMs).toISOString(),
        isLiveEvent: slot.isLiveEvent,
        hasReplay: isPast || ch.catchupDays > 0,
        replayStreamUrl: ch.fallbackStreamUrl || ch.streamUrl,
      });
    });
  }
  return programs;
}

export function getCurrentProgramForChannel(
  programs: EpgProgram[],
  channelId: string,
  now: Date = new Date()
): EpgProgram | undefined {
  const nowMs = now.getTime();
  return programs.find(
    (p) =>
      p.channelId === channelId &&
      new Date(p.startIso).getTime() <= nowMs &&
      new Date(p.endIso).getTime() > nowMs
  );
}

export function getNextProgramForChannel(
  programs: EpgProgram[],
  channelId: string,
  now: Date = new Date()
): EpgProgram | undefined {
  const nowMs = now.getTime();
  return programs
    .filter((p) => p.channelId === channelId && new Date(p.startIso).getTime() > nowMs)
    .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime())[0];
}
