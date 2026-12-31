import type { Pattern, SoundProfile } from '../types';
import type { LessonDemo, LessonLevel, LessonModule, LessonVisual, Lesson } from './lessons';
import {
  makeBassTrack,
  makeChordTrack,
  makeLeadTrack,
  makePadTrack,
  maskToSteps,
  withTracks,
} from './theory';
import type { PartialMix } from './theory';

export const pat = (layers: Parameters<typeof withTracks>[0]): Pattern => withTracks(layers);

export const drums = (kick: string, snare: string, hat: string): Pattern =>
  pat({
    kick: maskToSteps(kick),
    snare: maskToSteps(snare),
    hat: maskToSteps(hat),
  });

export const full = (_bpm = 120): Pattern =>
  pat({
    kick: maskToSteps('x...x...x...x...'),
    snare: maskToSteps('....x.......x...'),
    hat: maskToSteps('..x...x...x...x.'),
    bass: makeBassTrack(36, 'offbeat'),
    chords: makeChordTrack(60, 'min7', 'syncopation'),
    lead: makeLeadTrack(72, 'phrase'),
    pad: makePadTrack(48, 'min7', [0, 8]),
  });

export const demo = (
  id: string,
  label: string,
  caption: string,
  bpm: number,
  pattern: Pattern,
  extra: { bars?: number; swing?: number; kit?: Partial<SoundProfile>; mix?: PartialMix } = {},
): LessonDemo => ({
  id,
  label,
  caption,
  bpm,
  bars: 2,
  pattern,
  ...extra,
});

export const lesson = (
  level: LessonLevel,
  id: string,
  module: LessonModule,
  title: string,
  subtitle: string,
  minutes: number,
  intro: string,
  bullets: string[],
  flTip: string,
  takeaway: string,
  visual: LessonVisual,
  demos: LessonDemo[],
  studioCta = false,
): Lesson => ({
  id,
  level,
  module,
  title,
  subtitle,
  minutes,
  intro,
  bullets,
  flTip,
  takeaway,
  visual,
  demos,
  studioCta,
});
