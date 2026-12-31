import type { StudioAudioClip } from '../types';

const DB_NAME = 'setka-audio';
const DB_VERSION = 1;
const STORE = 'clips';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Хранилище звуков недоступно'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Хранилище звуков недоступно'));
  });
}

/** Сохраняет звук клипа в IndexedDB: в localStorage большие файлы не помещаются. */
export async function saveClipBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Не удалось сохранить звук'));
      tx.onabort = () => reject(tx.error ?? new Error('Не удалось сохранить звук'));
    });
  } finally {
    db.close();
  }
}

export async function getClipBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error('Не удалось прочитать звук'));
    });
  } finally {
    db.close();
  }
}

/** Сколько «столбиков» показывать в форме волны. */
export const WAVE_BARS = 96;

/** Считает форму волны: максимальная амплитуда на каждом участке. */
export function computePeaks(buffer: AudioBuffer, buckets = WAVE_BARS): number[] {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const data: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) data.push(buffer.getChannelData(ch));
  const peaks: number[] = [];
  let maxPeak = 0.0001;
  for (let bucket = 0; bucket < buckets; bucket++) {
    const from = Math.floor((bucket / buckets) * frames);
    const to = Math.max(from + 1, Math.floor(((bucket + 1) / buckets) * frames));
    const stride = Math.max(1, Math.floor((to - from) / 300));
    let peak = 0;
    for (let ch = 0; ch < channels; ch++) {
      const channel = data[ch];
      for (let i = from; i < to; i += stride) {
        const value = Math.abs(channel[i] ?? 0);
        if (value > peak) peak = value;
      }
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  return peaks.map((peak) => Math.max(0.04, Math.min(1, peak / maxPeak)));
}

/** Отделяет метаданные клипа от буфера и формы волны — для сохранения в проект. */
export function clipMetaOf(clip: StudioAudioClip): StudioAudioClip {
  return {
    id: clip.id,
    name: clip.name,
    startSec: clip.startSec,
    trimStart: clip.trimStart,
    trimEnd: clip.trimEnd,
    duration: clip.duration,
    gain: clip.gain,
    mute: clip.mute,
    source: clip.source,
  };
}
