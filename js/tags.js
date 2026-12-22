// The tags of the daily check. `top` shows at once, `more` opens with "See more".
import { tags as own, days } from './store.js';
import { pick } from './i18n.js';
import { todayKey, add } from './dates.js';

const T = {
  // who
  alone: ['person', 'Da solo', 'Alone'],
  partner: ['heart', 'Partner', 'Partner'],
  family: ['family', 'Famiglia', 'Family'],
  friends: ['friends', 'Amici', 'Friends'],
  kids: ['child', 'Figli', 'Kids'],
  colleagues: ['board', 'Colleghi', 'Colleagues'],
  relatives: ['family', 'Parenti', 'Relatives'],
  flatmates: ['key', 'Coinquilini', 'Flatmates'],
  classmates: ['cap', 'Compagni di studi', 'Classmates'],
  pets: ['paw', 'Animali', 'Pets'],
  newpeople: ['chat', 'Persone nuove', 'New people'],

  // what
  sleptwell: ['bed', 'Dormito bene', 'Slept well'],
  sleptbad: ['bed', 'Dormito male', 'Slept badly'],
  movies: ['tv', 'Film e TV', 'Movies and TV'],
  music: ['music', 'Musica', 'Music'],
  walk: ['shoe', 'Camminata', 'Walk'],
  sleptlittle: ['bed', 'Dormito poco', 'Slept little'],
  training: ['dumbbell', 'Allenamento', 'Training'],
  work: ['briefcase', 'Lavoro', 'Work'],
  outfriends: ['glass', 'Uscita con amici', 'Out with friends'],
  atewell: ['apple', 'Mangiato bene', 'Ate well'],
  atebad: ['burger', 'Mangiato male', 'Ate badly'],
  study: ['book', 'Studio', 'Study'],
  reading: ['novel', 'Lettura', 'Reading'],
  cooking: ['pot', 'Cucinato', 'Cooking'],
  chores: ['broom', 'Faccende', 'Chores'],
  shopping: ['bag', 'Shopping', 'Shopping'],
  games: ['pad', 'Videogiochi', 'Video games'],
  social: ['phone', 'Social', 'Social media'],
  relax: ['sofa', 'Relax', 'Relax'],
  meditation: ['lotus', 'Meditazione', 'Meditation'],
  party: ['cake', 'Festa', 'Party'],
  creative: ['brush', 'Creatività', 'Creative time'],
  nature: ['leaf', 'Natura', 'Nature'],
  argument: ['bolt', 'Litigio', 'Argument'],
  sick: ['sick', 'Poco bene', 'Unwell'],

  // where
  home: ['home', 'Casa', 'Home'],
  office: ['office', 'Ufficio', 'Office'],
  school: ['school', 'Scuola', 'School'],
  out: ['trees', 'In giro', 'Out and about'],
  travel: ['car', 'In viaggio', 'Travelling'],
  cinema: ['cinema', 'Cinema', 'Cinema'],
  vacation: ['beach', 'In vacanza', 'On vacation'],
  uni: ['cap', 'Università', 'University'],
  gym: ['dumbbell', 'Palestra', 'Gym'],
  restaurant: ['fork', 'Ristorante', 'Restaurant'],
  bar: ['cup', 'Bar', 'Café'],
  friendshome: ['door', 'Da amici', 'At a friend’s'],
  sea: ['waves', 'Mare', 'Seaside'],
  mountains: ['mountain', 'Montagna', 'Mountains'],
  train: ['train', 'Mezzi pubblici', 'Public transport'],
};

export const GROUPS = [
  {
    id: 'who',
    q: ['Con chi eri?', 'Who were you with?'],
    top: ['alone', 'partner', 'family', 'friends', 'kids', 'colleagues'],
    more: ['relatives', 'flatmates', 'classmates', 'pets', 'newpeople'],
  },
  {
    id: 'what',
    q: ['Cosa stavi facendo?', 'What were you doing?'],
    top: ['sleptwell', 'sleptbad', 'movies', 'music', 'walk', 'sleptlittle', 'training', 'work', 'outfriends', 'atewell', 'atebad'],
    more: ['study', 'reading', 'cooking', 'chores', 'shopping', 'games', 'social', 'relax', 'meditation', 'party', 'creative', 'nature', 'argument', 'sick'],
  },
  {
    id: 'where',
    q: ['Dove eri?', 'Where were you?'],
    top: ['home', 'office', 'school', 'out', 'travel', 'cinema', 'vacation'],
    more: ['uni', 'gym', 'restaurant', 'bar', 'friendshome', 'sea', 'mountains', 'train'],
  },
];

export function tagInfo(id) {
  if (T[id]) return { id, icon: T[id][0], label: pick(T[id].slice(1)) };
  const mine = own.get(id);
  return mine ? { id, icon: mine.icon, label: mine.label, own: true, gone: mine.gone } : null;
}

export const ownTags = (group) => [...own.values()]
  .filter((x) => !x.gone && (!group || x.group === group))
  .sort((a, b) => a.made - b.made)
  .map((x) => x.id);

export const allTags = (g) => [...g.top, ...ownTags(g.id), ...g.more];

// What shows before "See more": the fixed ones, your own, and any other you use often.
export function suggested(g, selected) {
  const often = new Map();
  const from = add(todayKey(), -30);
  for (const [date, day] of days) {
    if (date < from) continue;
    for (const id of day.check?.[g.id] || []) often.set(id, (often.get(id) || 0) + 1);
  }
  const extra = g.more.filter((id) => selected.includes(id) || (often.get(id) || 0) >= 3);
  // A tag deleted later still shows on the days that used it.
  const old = selected.filter((id) => own.get(id)?.gone);
  return [...g.top, ...ownTags(g.id), ...extra, ...old];
}
