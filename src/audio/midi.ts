import type { Pattern, TrackId } from '../types';
import { downloadBlob } from './wav';

/** Стандартный MIDI-файл (SMF Type 1): темп, тактовый размер и по дорожке на каждый инструмент. */

const PPQ = 480;
const TICKS_PER_STEP = PPQ / 4; // 16 шагов на такт 4/4, шаг = шестнадцатая нота

interface NoteEvent {
  step: number;
  note: number;
  durSteps: number;
  velocity: number;
}

interface TrackPlan {
  id: TrackId;
  name: string;
  channel: number;
  /** null — ударные (10-й канал MIDI, без Program Change). */
  program: number | null;
  maxHold: number;
  gate: number;
  velocity: number;
}

const TRACK_PLANS: TrackPlan[] = [
  { id: 'kick', name: 'Kick', channel: 9, program: null, maxHold: 1, gate: 0.5, velocity: 118 },
  { id: 'snare', name: 'Snare', channel: 9, program: null, maxHold: 1, gate: 0.5, velocity: 110 },
  { id: 'hat', name: 'Hat', channel: 9, program: null, maxHold: 1, gate: 0.5, velocity: 92 },
  { id: 'bass', name: 'Bass', channel: 0, program: 38, maxHold: 4, gate: 0.9, velocity: 108 },
  { id: 'chords', name: 'Chords', channel: 1, program: 4, maxHold: 8, gate: 0.94, velocity: 96 },
  { id: 'lead', name: 'Lead', channel: 2, program: 81, maxHold: 2, gate: 0.88, velocity: 102 },
  { id: 'pad', name: 'Pad', channel: 3, program: 89, maxHold: 16, gate: 0.98, velocity: 86 },
  { id: 'guitar', name: 'Guitar', channel: 4, program: 27, maxHold: 4, gate: 0.92, velocity: 104 },
  { id: 'guitar2', name: 'Guitar 2', channel: 5, program: 27, maxHold: 4, gate: 0.92, velocity: 102 },
  { id: 'guitar3', name: 'Guitar 3', channel: 6, program: 33, maxHold: 4, gate: 0.94, velocity: 100 },
];

const DRUM_NOTES: Partial<Record<TrackId, number>> = { kick: 36, snare: 38, hat: 42 };

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pushText(target: number[], text: string): void {
  for (let i = 0; i < text.length; i++) target.push(text.charCodeAt(i) & 0x7f);
}

function pushUint16(target: number[], value: number): void {
  target.push((value >> 8) & 0xff, value & 0xff);
}

function pushUint32(target: number[], value: number): void {
  target.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function pushVlq(target: number[], value: number): void {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v = Math.floor(v / 128);
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  target.push(...bytes);
}

function textMeta(type: number, text: string): number[] {
  const bytes: number[] = [];
  pushText(bytes, text);
  const out: number[] = [0xff, type];
  pushVlq(out, bytes.length);
  out.push(...bytes);
  return out;
}

function wrapTrack(events: number[]): number[] {
  const out: number[] = [];
  out.push(0x4d, 0x54, 0x72, 0x6b); // MTrk
  pushUint32(out, events.length);
  out.push(...events);
  return out;
}

/** Собирает ноты дорожки из всех тактов паттерна. */
function collectNotes(plan: TrackPlan, patterns: Pattern[]): NoteEvent[] {
  const notes: NoteEvent[] = [];
  patterns.forEach((pattern, barIndex) => {
    const steps = pattern[plan.id] ?? [];
    for (let step = 0; step < 16; step++) {
      const data = steps[step];
      if (!data?.on) continue;
      let count = 1;
      if (plan.program !== null) {
        count = 1;
        while (count < 16 && !steps[(step + count) % 16]?.on) count++;
        count = Math.min(count, plan.maxHold);
      }
      const durSteps = Math.max(plan.program === null ? 0.4 : 0.25, count * plan.gate);
      const baseStep = barIndex * 16 + step;
      let values: number[];
      if (plan.program === null) {
        values = [DRUM_NOTES[plan.id] ?? 36];
      } else if (plan.id === 'bass' || plan.id === 'lead') {
        values = [data.note ?? (plan.id === 'bass' ? 36 : 72)];
      } else {
        values = data.notes && data.notes.length > 0 ? data.notes : [data.note ?? 48];
      }
      for (const note of values) {
        notes.push({ step: baseStep, note, durSteps, velocity: plan.velocity });
      }
    }
  });
  return notes;
}

/** Кодирует паттерны (1–4 такта) в MIDI-файл. */
export function encodeMidi(patterns: Pattern[], bpm: number, swing = 0): Uint8Array {
  const list = patterns.length > 0 ? patterns : [];
  const tempo = clampNumber(Math.round(bpm), 30, 300);
  const microsPerQuarter = Math.round(60000000 / tempo);

  const tracks: number[][] = [];

  // Дорожка 0: темп, размер 4/4 и название.
  const meta: number[] = [0, ...textMeta(0x03, 'Setka')];
  meta.push(0, 0xff, 0x51, 0x03, (microsPerQuarter >> 16) & 0xff, (microsPerQuarter >> 8) & 0xff, microsPerQuarter & 0xff);
  meta.push(0, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08); // 4/4
  meta.push(0, 0xff, 0x2f, 0x00);
  tracks.push(wrapTrack(meta));

  const swingTicks = clampNumber(swing, 0, 0.5) * TICKS_PER_STEP;

  for (const plan of TRACK_PLANS) {
    const notes = collectNotes(plan, list);
    if (notes.length === 0) continue;

    interface RawEvent {
      tick: number;
      order: number;
      bytes: number[];
    }
    const events: RawEvent[] = [];
    for (const note of notes) {
      const stepAbs = note.step % 16;
      const shift = stepAbs % 4 === 2 ? swingTicks : 0;
      const start = note.step * TICKS_PER_STEP + shift;
      const end = start + Math.max(24, Math.round(note.durSteps * TICKS_PER_STEP));
      const vel = clampNumber(note.velocity, 1, 127);
      const pitch = clampNumber(Math.round(note.note), 0, 127);
      events.push({ tick: start, order: 2, bytes: [0x90 | plan.channel, pitch, vel] });
      events.push({ tick: end, order: 1, bytes: [0x80 | plan.channel, pitch, 0] });
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order || a.bytes[1] - b.bytes[1]);

    const data: number[] = [0, ...textMeta(0x03, plan.name)];
    if (plan.program !== null) data.push(0, 0xc0 | plan.channel, plan.program);
    let previousTick = 0;
    for (const event of events) {
      pushVlq(data, event.tick - previousTick);
      previousTick = event.tick;
      data.push(...event.bytes);
    }
    pushVlq(data, 0);
    data.push(0xff, 0x2f, 0x00);
    tracks.push(wrapTrack(data));
  }

  const out: number[] = [];
  out.push(0x4d, 0x54, 0x68, 0x64); // MThd
  pushUint32(out, 6);
  pushUint16(out, 1); // формат 1: темп-дорожка + инструменты
  pushUint16(out, tracks.length);
  pushUint16(out, PPQ);
  for (const track of tracks) out.push(...track);
  return new Uint8Array(out);
}

/** Скачивает паттерн как MIDI-файл. */
export function downloadMidi(patterns: Pattern[], bpm: number, swing: number, fileName: string): void {
  const bytes = encodeMidi(patterns, bpm, swing);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  downloadBlob(new Blob([buffer], { type: 'audio/midi' }), fileName);
}

