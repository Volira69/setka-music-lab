import type {
  KitPresetIds,
  MixMap,
  Pattern,
  StudioAudioClip,
  StudioMelodicSettings,
  TrackId,
  TrackMix,
} from '../types';
import {
  DEFAULT_KIT_PRESET_IDS,
  DEFAULT_MIX,
  DEFAULT_STUDIO_SETTINGS,
  TRACK_IDS,
  blankPattern,
  defaultGuitarPattern,
} from '../music/theory';
import { readStorage, writeStorage } from './storage';

export interface StudioProject {
  id: string;
  title: string;
  savedAt: number;
  bpm: number;
  swing: number;
  bars: number;
  settings: StudioMelodicSettings;
  patterns: Pattern[];
  mix: Record<TrackId, TrackMix>;
  kitPresets: KitPresetIds;
  /** Записанные и загруженные аудиодорожки: звук лежит в IndexedDB под id клипа. */
  audioClips?: StudioAudioClip[];
}

const PROJECTS_KEY = 'setka.studioProjects.v1';
export const MAX_PROJECTS = 8;

/** Дорожки, которые были в проектах до появления гитары: старые проекты читаются без них. */
const LEGACY_TRACK_IDS: TrackId[] = ['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad'];

export function clonePattern(pattern: Pattern): Pattern {
  const base = blankPattern();
  const result = {} as Pattern;
  for (const id of TRACK_IDS) {
    const steps = pattern[id] ?? base[id];
    result[id] = steps.map((step) => ({ ...step, notes: step.notes ? [...step.notes] : undefined }));
  }
  return result;
}

export function cloneDefaultMix(): Record<TrackId, TrackMix> {
  return Object.fromEntries(TRACK_IDS.map((id) => [id, { ...DEFAULT_MIX[id] }])) as Record<TrackId, TrackMix>;
}

export function normalizeMix(mix?: MixMap): Record<TrackId, TrackMix> {
  const base = cloneDefaultMix();
  for (const id of TRACK_IDS) {
    const entry = mix?.[id];
    if (entry) base[id] = { ...base[id], ...entry };
  }
  return base;
}

export function normalizeKitPresets(ids?: Partial<KitPresetIds>): KitPresetIds {
  return { ...DEFAULT_KIT_PRESET_IDS, ...(ids ?? {}) };
}

export function normalizeSettings(settings: Partial<StudioMelodicSettings>): StudioMelodicSettings {
  const mode: 'chords' | 'notes' = settings.guitarMode === 'notes' ? 'notes' : 'chords';
  return {
    ...DEFAULT_STUDIO_SETTINGS,
    ...settings,
    guitarRoot: typeof settings.guitarRoot === 'number' ? settings.guitarRoot : DEFAULT_STUDIO_SETTINGS.guitarRoot,
    guitarMode: mode,
    guitarChordType: settings.guitarChordType ?? DEFAULT_STUDIO_SETTINGS.guitarChordType,
    guitarPattern: settings.guitarPattern ?? defaultGuitarPattern(mode),
    guitarCount: Math.max(1, Math.min(3, Math.round(settings.guitarCount ?? 1))),
    guitar2Root: settings.guitar2Root ?? DEFAULT_STUDIO_SETTINGS.guitar2Root,
    guitar2Mode: settings.guitar2Mode === 'chords' ? 'chords' : 'notes',
    guitar2ChordType: settings.guitar2ChordType ?? DEFAULT_STUDIO_SETTINGS.guitar2ChordType,
    guitar2Pattern: settings.guitar2Pattern ?? defaultGuitarPattern(settings.guitar2Mode === 'chords' ? 'chords' : 'notes'),
    guitar3Root: settings.guitar3Root ?? DEFAULT_STUDIO_SETTINGS.guitar3Root,
    guitar3Mode: settings.guitar3Mode === 'chords' ? 'chords' : 'notes',
    guitar3ChordType: settings.guitar3ChordType ?? DEFAULT_STUDIO_SETTINGS.guitar3ChordType,
    guitar3Pattern: settings.guitar3Pattern ?? defaultGuitarPattern(settings.guitar3Mode === 'chords' ? 'chords' : 'notes'),
  };
}

function isLegacyPattern(value: unknown): value is Pattern {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Pattern>;
  return LEGACY_TRACK_IDS.every((id) => Array.isArray(candidate[id]) && candidate[id]!.length === 16);
}

function isClipMeta(value: unknown): value is StudioAudioClip {
  if (!value || typeof value !== 'object') return false;
  const clip = value as Partial<StudioAudioClip>;
  return (
    typeof clip.id === 'string' &&
    typeof clip.name === 'string' &&
    typeof clip.startSec === 'number' &&
    typeof clip.trimStart === 'number' &&
    typeof clip.trimEnd === 'number' &&
    typeof clip.duration === 'number' &&
    typeof clip.gain === 'number' &&
    typeof clip.mute === 'boolean'
  );
}

export function normalizeAudioClips(list: unknown): StudioAudioClip[] {
  return Array.isArray(list) ? list.filter(isClipMeta) : [];
}

export function loadProjects(): StudioProject[] {
  const raw = readStorage<unknown>(PROJECTS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeProject(item))
    .filter((item): item is StudioProject => item !== null)
    .slice(0, MAX_PROJECTS);
}

export function saveProjects(projects: StudioProject[]): void {
  writeStorage(PROJECTS_KEY, projects.slice(0, MAX_PROJECTS));
}


/* ------------------------------------------------------------------ */
/* Файл проекта: скачать .json и загрузить обратно                     */
/* ------------------------------------------------------------------ */

export const PROJECT_FILE_FORMAT = 'setka-project';
export const PROJECT_FILE_VERSION = 1;

export interface ProjectFile {
  format: typeof PROJECT_FILE_FORMAT;
  version: number;
  exportedAt: number;
  /** Подсказка для человека: что лежит внутри файла. */
  about: string;
  project: StudioProject;
}

/** Собирает содержимое файла проекта: настройки, дорожки, ноты и параметры микса. */
export function buildProjectFile(project: StudioProject): ProjectFile {
  return {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    exportedAt: Date.now(),
    about: 'Проект «Сетки»: темп, длина лупа, дорожки с нотами, громкость, панорама, пресеты звука и метаданные аудиодорожек. Записи микрофона и файлы в JSON не входят.',
    project: {
      ...project,
      patterns: (project.patterns ?? []).map(clonePattern),
      settings: normalizeSettings(project.settings),
      mix: normalizeMix(project.mix),
      kitPresets: normalizeKitPresets(project.kitPresets),
      audioClips: normalizeAudioClips(project.audioClips),
    },
  };
}

/** Проверяет и приводит к рабочему виду проект из файла или из памяти. */
export function normalizeProject(value: unknown): StudioProject | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<StudioProject>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.title !== 'string' ||
    typeof candidate.bpm !== 'number' ||
    !Number.isFinite(candidate.bpm) ||
    !Array.isArray(candidate.patterns) ||
    candidate.patterns.length === 0 ||
    !candidate.patterns.every(isLegacyPattern) ||
    !candidate.settings
  ) {
    return null;
  }
  const list = candidate.patterns.map((pattern) => clonePattern(pattern));
  const count = Math.max(1, Math.min(4, Math.round(candidate.bars || list.length)));
  return {
    id: candidate.id || `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    title: (candidate.title || 'Мой бит').slice(0, 60),
    savedAt: typeof candidate.savedAt === 'number' && Number.isFinite(candidate.savedAt) ? candidate.savedAt : Date.now(),
    bpm: Math.max(60, Math.min(200, Math.round(candidate.bpm))),
    swing: typeof candidate.swing === 'number' && Number.isFinite(candidate.swing) ? Math.max(0, Math.min(0.4, candidate.swing)) : 0,
    bars: count,
    settings: normalizeSettings(candidate.settings),
    patterns: list.slice(0, count),
    mix: normalizeMix(candidate.mix),
    kitPresets: normalizeKitPresets(candidate.kitPresets),
    audioClips: normalizeAudioClips(candidate.audioClips),
  };
}

/** Читает файл проекта «Сетки» (формат setka-project или просто объект проекта). */
export function parseProjectFile(text: string): StudioProject | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const record = data as { format?: unknown; project?: unknown };
  if (record.format !== undefined && record.format !== PROJECT_FILE_FORMAT) return null;
  const source = record.project && typeof record.project === 'object' ? record.project : data;
  return normalizeProject(source);
}

export function projectFileName(title: string): string {
  const clean = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 50);
  return `setka-${clean || 'project'}.json`;
}
