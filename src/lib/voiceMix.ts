import { useSyncExternalStore } from 'react';
import { readStorage, writeStorage } from './storage';

/** Какие голосовые дорожки включать вместе с песнями в «Игре» и курсе синтезатора. */
const KEY = 'setka.voiceWithSong.v1';

function loadIds(): string[] {
  const raw = readStorage<unknown>(KEY, []);
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

let ids: string[] = loadIds();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string[] {
  return ids;
}

export function setVoiceWithSong(id: string, on: boolean): void {
  const has = ids.includes(id);
  if (has === on) return;
  ids = on ? [...ids, id] : ids.filter((item) => item !== id);
  writeStorage(KEY, ids);
  for (const listener of listeners) listener();
}

export function useVoiceMixIds(): string[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
