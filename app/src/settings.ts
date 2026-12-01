import { File, Paths } from 'expo-file-system';

import type { Language } from './api';

export type SchoolType = 'basisschool' | 'vmbo' | 'havo' | 'vwo' | 'mbo';
export type SchoolLevel = { type: SchoolType; year: number };

export type Settings = {
  language: Language;
  level: SchoolLevel | null;
};

// Must match the server's ranges.
export const SCHOOL_TYPES: { type: SchoolType; years: number[] }[] = [
  { type: 'basisschool', years: [5, 6, 7, 8] },
  { type: 'vmbo', years: [1, 2, 3, 4] },
  { type: 'havo', years: [1, 2, 3, 4, 5] },
  { type: 'vwo', years: [1, 2, 3, 4, 5, 6] },
  { type: 'mbo', years: [1, 2, 3, 4] },
];

const TYPE_LABELS: Record<Language, Record<SchoolType, string>> = {
  nl: { basisschool: 'Basisschool', vmbo: 'VMBO', havo: 'HAVO', vwo: 'VWO', mbo: 'MBO' },
  en: { basisschool: 'Primary school', vmbo: 'VMBO', havo: 'HAVO', vwo: 'VWO', mbo: 'MBO' },
};

export function typeLabel(type: SchoolType, lang: Language) {
  return TYPE_LABELS[lang][type];
}

export function yearLabel(type: SchoolType, year: number, lang: Language) {
  if (type === 'basisschool') return `${lang === 'nl' ? 'groep' : 'group'} ${year}`;
  if (type === 'mbo') return `${lang === 'nl' ? 'jaar' : 'year'} ${year}`;
  return `${lang === 'nl' ? 'klas' : 'year'} ${year}`;
}

export function levelLabel(level: SchoolLevel, lang: Language) {
  return `${typeLabel(level.type, lang)} ${yearLabel(level.type, level.year, lang)}`;
}

const DEFAULTS: Settings = { language: 'nl', level: null };
const settingsFile = new File(Paths.document, 'settings.json');

function isValidLevel(l: unknown): l is SchoolLevel {
  if (!l || typeof l !== 'object') return false;
  const { type, year } = l as SchoolLevel;
  return SCHOOL_TYPES.some((t) => t.type === type && t.years.includes(year));
}

export async function loadSettings(): Promise<Settings> {
  try {
    if (!settingsFile.exists) return DEFAULTS;
    const raw = JSON.parse(await settingsFile.text());
    return {
      language: raw.language === 'en' ? 'en' : 'nl',
      level: isValidLevel(raw.level) ? raw.level : null,
    };
  } catch {
    return DEFAULTS;
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  try {
    if (!settingsFile.exists) settingsFile.create();
    await settingsFile.write(JSON.stringify(settings));
  } catch (err) {
    console.warn('Could not save settings', err);
  }
}
