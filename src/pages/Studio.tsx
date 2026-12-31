import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { Check, Download, Minus, MoveHorizontal, Play, Plus, Sparkles, Square, Volume1, Volume2, VolumeX } from 'lucide-react';
import { engine } from '../audio/engine';
import { stopClipPlayback } from '../lib/clipPlayer';
import { downloadMidi } from '../audio/midi';
import { downloadBlob, safeFileName } from '../audio/wav';
import { useEngineState, usePlayhead } from '../audio/hooks';
import type {
  AudioClipPlayback,
  ChordQuality,
  KitPresetIds,
  Pattern,
  StudioAudioClip,
  StudioAudioClipRuntime,
  StudioMelodicSettings,
  StudioSnapshot,
  TrackId,
  TrackMix,
} from '../types';
import {
  BASS_PRESETS,
  BASS_ROOT_OPTIONS,
  CHORD_PRESETS,
  CHORD_ROOT_OPTIONS,
  CHORD_TYPES,
  GUITAR_ROOT_OPTIONS,
  LEAD_PRESETS,
  LEAD_ROOT_OPTIONS,
  SOUND_PRESETS,
  TRACK_IDS,
  TRACK_META,
  activeSteps,
  buildStudioKit,
  chordNotes,
  defaultGuitarPattern,
  makeBassTrack,
  makeChordTrack,
  makeGuitarTrack,
  makeGuitarTrackByNumber,
  makeLeadTrack,
  makePadTrack,
  midiToName,
  pitchClassName,
  type PresetTrackId,
  type StudioTemplate,
} from '../music/theory';
import type { StudioProject } from '../lib/studioProjects';
import { AudioMeter } from '../components/AudioMeter';
import { AudioTracks } from '../components/AudioTracks';
import { MixHealth } from '../components/MixHealth';
import { PracticePanel } from '../components/PracticePanel';
import { StudioSandbox } from '../components/StudioSandbox';

interface StudioProps {
  pattern: Pattern;
  setPattern: Dispatch<SetStateAction<Pattern>>;
  patterns: Pattern[];
  bars: number;
  setBars: (value: number) => void;
  activeBar: number;
  setActiveBar: (value: number) => void;
  bpm: number;
  setBpm: (value: number) => void;
  settings: StudioMelodicSettings;
  setSettings: Dispatch<SetStateAction<StudioMelodicSettings>>;
  mix: Record<TrackId, TrackMix>;
  setMix: Dispatch<SetStateAction<Record<TrackId, TrackMix>>>;
  swing: number;
  setSwing: (value: number) => void;
  kitPresets: KitPresetIds;
  setKitPresets: Dispatch<SetStateAction<KitPresetIds>>;
  loadedLabel: string | null;
  loadNonce: number;
  onResetDemo: () => void;
  templates: StudioTemplate[];
  onApplyTemplate: (template: StudioTemplate) => void;
  onApplyRandom: () => void;
  projects: StudioProject[];
  onSaveProject: (title: string) => void;
  onLoadProject: (project: StudioProject) => void;
  onDeleteProject: (id: string) => void;
  onDownloadProject: (title: string) => void;
  onDownloadSavedProject: (project: StudioProject) => void;
  onImportProject: (project: StudioProject) => void;
  onImportedError?: () => void;
  tasks: { snapshot: StudioSnapshot; completed: string[]; onComplete: (id: string) => void };
  /** Записанные и загруженные аудиодорожки студии. */
  audioClips: StudioAudioClipRuntime[];
  onAddAudioClip: (clip: StudioAudioClipRuntime) => void;
  onUpdateAudioClip: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemoveAudioClip: (id: string) => void;
  /** Открыта ли вкладка «Студия»: при уходе с неё микрофон выключается. */
  active: boolean;
}

function chordNameFromNotes(notes: number[] | undefined): string {
  if (!notes || notes.length === 0) return '';
  const root = notes[0];
  const third = notes[1] !== undefined ? notes[1] - root : 0;
  const seventh = notes[3] !== undefined ? notes[3] - root : undefined;
  let quality = '';
  if (third === 3) quality = seventh === 10 ? 'm7' : 'm';
  else if (third === 4) quality = seventh === 11 ? 'maj7' : '';
  return `${pitchClassName(root)}${quality}`;
}

function transposeSteps(steps: Pattern[TrackId], delta: number): Pattern[TrackId] {
  return steps.map((step) => {
    if (step.notes) return { ...step, notes: step.notes.map((note) => note + delta) };
    if (step.note !== undefined) return { ...step, note: step.note + delta };
    return step;
  });
}

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.02) return 'центр';
  const amount = Math.abs(Math.round(pan * 100));
  return `${pan < 0 ? 'Л' : 'П'} ${amount}`;
}

const PATTERN_OPTIONS: Record<'bass' | 'chords' | 'lead', Array<{ id: string; label: string }>> = {
  bass: BASS_PRESETS.map((preset) => ({ id: preset.id, label: preset.label })),
  chords: CHORD_PRESETS.map((preset) => ({ id: preset.id, label: preset.label })),
  lead: LEAD_PRESETS.map((preset) => ({ id: preset.id, label: preset.label })),
};

const BAR_LETTERS = ['A', 'B', 'C', 'D'];
const LOOP_LENGTHS = [1, 2, 4];

/** Клавиши-пианино A–K: белые клавиши одной октавы. */
const PIANO_KEYS: Array<{ code: string; key: string; semitone: number }> = [
  { code: 'KeyA', key: 'A', semitone: 0 },
  { code: 'KeyS', key: 'S', semitone: 2 },
  { code: 'KeyD', key: 'D', semitone: 4 },
  { code: 'KeyF', key: 'F', semitone: 5 },
  { code: 'KeyG', key: 'G', semitone: 7 },
  { code: 'KeyH', key: 'H', semitone: 9 },
  { code: 'KeyJ', key: 'J', semitone: 11 },
  { code: 'KeyK', key: 'K', semitone: 12 },
];

/** Мелодические дорожки: их приглушает режим «Только ударные». */
const MELODIC_TRACK_IDS: TrackId[] = ['bass', 'chords', 'lead', 'pad', 'guitar', 'guitar2', 'guitar3'];
const isGuitarId = (id: TrackId): id is 'guitar' | 'guitar2' | 'guitar3' => id === 'guitar' || id === 'guitar2' || id === 'guitar3';

export function Studio({
  pattern,
  setPattern,
  patterns,
  bars,
  setBars,
  activeBar,
  setActiveBar,
  bpm,
  setBpm,
  settings,
  setSettings,
  mix,
  setMix,
  swing,
  setSwing,
  kitPresets,
  setKitPresets,
  loadedLabel,
  loadNonce,
  onResetDemo,
  templates,
  onApplyTemplate,
  onApplyRandom,
  projects,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onDownloadProject,
  onDownloadSavedProject,
  onImportProject,
  onImportedError,
  tasks,
  audioClips,
  onAddAudioClip,
  onUpdateAudioClip,
  onRemoveAudioClip,
  active,
}: StudioProps) {
  const kit = useMemo(() => buildStudioKit(kitPresets), [kitPresets]);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [drumOnly, setDrumOnly] = useState(false);
  const drumOnlyPrevRef = useRef<Partial<Record<TrackId, boolean>> | null>(null);
  const [pianoInstrument, setPianoInstrument] = useState<'lead' | 'bass'>('lead');
  const [pressedKeys, setPressedKeys] = useState<string[]>([]);
  const pianoInstrumentRef = useRef(pianoInstrument);
  pianoInstrumentRef.current = pianoInstrument;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const audioClipsRef = useRef(audioClips);
  audioClipsRef.current = audioClips;
  const audioPlayback = (): AudioClipPlayback[] =>
    audioClipsRef.current
      .filter((clip): clip is StudioAudioClipRuntime & { buffer: AudioBuffer } => clip.buffer !== null)
      .map((clip) => ({
        startSec: clip.startSec,
        trimStart: clip.trimStart,
        trimEnd: clip.trimEnd,
        gain: clip.gain,
        mute: clip.mute,
        buffer: clip.buffer,
      }));
  const patternRef = useRef(pattern);
  const patternsRef = useRef(patterns);
  const barsRef = useRef(bars);
  const bpmRef = useRef(bpm);
  const mixRef = useRef(mix);
  const swingRef = useRef(swing);
  const kitRef = useRef(kit);
  patternRef.current = pattern;
  patternsRef.current = patterns;
  barsRef.current = bars;
  bpmRef.current = bpm;
  mixRef.current = mix;
  swingRef.current = swing;
  kitRef.current = kit;

  const engineState = useEngineState();
  const isPlaying = engineState.playing && engineState.mode === 'loop' && engineState.sourceId === 'studio';
  const playhead = usePlayhead(isPlaying);
  // Бегунок показывает шаг только в том такте, который сейчас виден на экране.
  const playingBar = isPlaying ? playhead.sectionIndex : -1;
  const stepNow = isPlaying && playingBar === activeBar ? playhead.step : -1;
  const currentBeat = stepNow >= 0 ? Math.floor(stepNow / 4) : -1;

  const updateSteps = (track: TrackId, updater: (steps: Pattern[TrackId]) => Pattern[TrackId]) => {
    setPattern((previous) => ({ ...previous, [track]: updater(previous[track]) }));
  };

  const toggleStep = (track: TrackId, index: number) => {
    updateSteps(track, (steps) => steps.map((step, i) => (i === index ? { ...step, on: !step.on } : step)));
  };

  const updateMix = (track: TrackId, patch: Partial<TrackMix>) => {
    // Ручное переключение Mute выходит из режима «Только ударные».
    if (drumOnly && patch.mute !== undefined) {
      setDrumOnly(false);
      drumOnlyPrevRef.current = null;
    }
    setMix((previous) => ({ ...previous, [track]: { ...previous[track], ...patch } }));
  };

  /** Режим «Только ударные»: одним нажатием приглушает все мелодические дорожки. */
  const toggleDrumOnly = () => {
    if (!drumOnly) {
      const previousMutes: Partial<Record<TrackId, boolean>> = {};
      for (const id of MELODIC_TRACK_IDS) previousMutes[id] = mix[id]?.mute === true;
      drumOnlyPrevRef.current = previousMutes;
      setMix((previous) => {
        const next = { ...previous };
        for (const id of MELODIC_TRACK_IDS) next[id] = { ...next[id], mute: true };
        return next;
      });
      setDrumOnly(true);
    } else {
      const previousMutes = drumOnlyPrevRef.current ?? {};
      setMix((previous) => {
        const next = { ...previous };
        for (const id of MELODIC_TRACK_IDS) next[id] = { ...next[id], mute: previousMutes[id] === true };
        return next;
      });
      drumOnlyPrevRef.current = null;
      setDrumOnly(false);
    }
  };

  const playPianoKey = (key: string, semitone: number, autoRelease = true) => {
    const instrument = pianoInstrumentRef.current;
    const base = instrument === 'bass' ? settingsRef.current.bassRoot : settingsRef.current.leadRoot;
    void engine.playNote(instrument, base + semitone, kitRef.current);
    setPressedKeys((previous) => (previous.includes(key) ? previous : [...previous, key]));
    if (autoRelease) {
      window.setTimeout(() => setPressedKeys((previous) => previous.filter((item) => item !== key)), 180);
    }
  };

  // Сброс режима «Только ударные» при загрузке проекта, шаблона, генератора или демо.
  useEffect(() => {
    setDrumOnly(false);
    drumOnlyPrevRef.current = null;
  }, [loadNonce]);

  // Отдельное прослушивание дорожки уступает место лупу и выключается при уходе с вкладки.
  useEffect(() => {
    if (isPlaying) stopClipPlayback();
  }, [isPlaying]);

  useEffect(() => {
    if (!active) stopClipPlayback();
  }, [active]);

  // Клавиатура-пианино: клавиши A–K играют ноты лидом или басом, пока открыта вкладка «Студия».
  useEffect(() => {
    if (!active) {
      setPressedKeys([]);
      return;
    }
    const isTyping = (target: EventTarget | null): boolean => {
      const element = target as HTMLElement | null;
      if (!element) return false;
      const tag = element.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
    };
    const findKey = (event: KeyboardEvent) =>
      PIANO_KEYS.find(
        (item) =>
          event.code === item.code ||
          (!event.code && event.key.toLowerCase() === item.key.toLowerCase()),
      );
    const handleDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const found = findKey(event);
      if (!found) return;
      event.preventDefault();
      playPianoKey(found.key, found.semitone, false);
    };
    const handleUp = (event: KeyboardEvent) => {
      const found = findKey(event);
      if (!found) return;
      setPressedKeys((previous) => previous.filter((item) => item !== found.key));
    };
    const handleBlur = () => setPressedKeys([]);
    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
      window.removeEventListener('blur', handleBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const togglePlayback = () => {
    if (isPlaying) {
      engine.stop();
      return;
    }
    void engine.playLoop(
      () => ({
        pattern: patternRef.current,
        patterns: patternsRef.current.slice(0, Math.max(1, barsRef.current)),
        bpm: bpmRef.current,
        mix: mixRef.current,
        kit: kitRef.current,
        swing: swingRef.current,
        audioClips: audioPlayback(),
      }),
      { sourceId: 'studio', initialBpm: bpmRef.current },
    );
  };

  /** Запускает луп после записи, если он ещё не играет: сразу слышно голос вместе с музыкой. */
  const startLoopIfStopped = () => {
    if (engine.getState().playing && engine.getState().sourceId === 'studio') return;
    window.setTimeout(() => {
      if (engine.getState().playing && engine.getState().sourceId === 'studio') return;
      void engine.playLoop(
        () => ({
          pattern: patternRef.current,
          patterns: patternsRef.current.slice(0, Math.max(1, barsRef.current)),
          bpm: bpmRef.current,
          mix: mixRef.current,
          kit: kitRef.current,
          swing: swingRef.current,
          audioClips: audioPlayback(),
        }),
        { sourceId: 'studio', initialBpm: bpmRef.current },
      );
    }, 40);
  };

  const changeBpm = (value: number) => {
    if (!Number.isFinite(value)) return;
    setBpm(Math.max(60, Math.min(200, Math.round(value))));
  };

  const handleDownload = async () => {
    if (exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const blob = await engine.renderLoopWav(
        {
          pattern: patternRef.current,
          patterns: patternsRef.current.slice(0, Math.max(1, barsRef.current)),
          bpm: bpmRef.current,
          mix: mixRef.current,
          kit: kitRef.current,
          swing: swingRef.current,
          audioClips: audioPlayback(),
        },
        { repeats: 4 },
      );
      const fileName = `setka-${safeFileName(`loop-${bpmRef.current}bpm`)}.wav`;
      downloadBlob(blob, fileName);
      setExportNote(`WAV готов: ${fileName}. Луп повторён 4 раза, файл сохранён в «Загрузки».`);
    } catch {
      setExportNote('Не получилось собрать WAV. Попробуй ещё раз или обнови страницу.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadMidi = () => {
    try {
      const list = patternsRef.current.slice(0, Math.max(1, barsRef.current));
      const fileName = `setka-${safeFileName(`pattern-${bpmRef.current}bpm`)}.mid`;
      downloadMidi(list, bpmRef.current, swingRef.current, fileName);
      setExportNote(
        `MIDI готов: ${fileName}. Паттерн (${list.length === 1 ? '1 такт' : `${list.length} такта`}) можно открыть в другой музыкальной программе.`,
      );
    } catch {
      setExportNote('Не получилось собрать MIDI. Попробуй ещё раз или обнови страницу.');
    }
  };

  /* --- мелодические настройки --- */

  const changeBassRoot = (root: number) => {
    const delta = root - settings.bassRoot;
    setSettings((previous) => ({ ...previous, bassRoot: root }));
    updateSteps('bass', (steps) =>
      settings.bassPattern === 'custom' ? transposeSteps(steps, delta) : makeBassTrack(root, settings.bassPattern),
    );
  };

  const changeBassPattern = (presetId: string) => {
    setSettings((previous) => ({ ...previous, bassPattern: presetId }));
    updateSteps('bass', () => makeBassTrack(settings.bassRoot, presetId));
  };

  const changeLeadRoot = (root: number) => {
    const delta = root - settings.leadRoot;
    setSettings((previous) => ({ ...previous, leadRoot: root }));
    updateSteps('lead', (steps) =>
      settings.leadPattern === 'custom' ? transposeSteps(steps, delta) : makeLeadTrack(root, settings.leadPattern),
    );
  };

  const changeLeadPattern = (presetId: string) => {
    setSettings((previous) => ({ ...previous, leadPattern: presetId }));
    updateSteps('lead', () => makeLeadTrack(settings.leadRoot, presetId));
  };

  const changeChordRoot = (root: number) => {
    const delta = root - settings.chordRoot;
    setSettings((previous) => ({ ...previous, chordRoot: root }));
    updateSteps('chords', (steps) =>
      settings.chordPattern === 'custom'
        ? transposeSteps(steps, delta)
        : makeChordTrack(root, settings.chordType, settings.chordPattern),
    );
    updateSteps('pad', (steps) =>
      settings.chordPattern === 'custom'
        ? transposeSteps(steps, delta)
        : makePadTrack(root - 12, settings.chordType, activeSteps(steps)),
    );
  };

  const changeChordType = (quality: ChordQuality) => {
    setSettings((previous) => ({ ...previous, chordType: quality }));
    updateSteps('chords', (steps) =>
      settings.chordPattern === 'custom'
        ? steps.map((step) => ({ ...step, notes: chordNotes(settings.chordRoot, quality) }))
        : makeChordTrack(settings.chordRoot, quality, settings.chordPattern),
    );
    updateSteps('pad', (steps) => steps.map((step) => ({ ...step, notes: chordNotes(settings.chordRoot - 12, quality) })));
  };

  const changeChordPattern = (presetId: string) => {
    setSettings((previous) => ({ ...previous, chordPattern: presetId }));
    updateSteps('chords', () => makeChordTrack(settings.chordRoot, settings.chordType, presetId));
  };

  /* --- гитары: основная (ритм), вторая (соло) и третья (бас-гитара) --- */

  const guitarCount = Math.max(1, Math.min(3, Math.round(settings.guitarCount ?? 1)));

  const guitarValues = (which: 1 | 2 | 3) => {
    if (which === 2) {
      return {
        id: 'guitar2' as const,
        root: settings.guitar2Root ?? 60,
        mode: (settings.guitar2Mode ?? 'notes') as 'chords' | 'notes',
        chordType: (settings.guitar2ChordType ?? 'min') as ChordQuality,
        pattern: settings.guitar2Pattern ?? 'phrase',
        test: 'guitar2',
      };
    }
    if (which === 3) {
      return {
        id: 'guitar3' as const,
        root: settings.guitar3Root ?? 43,
        mode: (settings.guitar3Mode ?? 'notes') as 'chords' | 'notes',
        chordType: (settings.guitar3ChordType ?? 'min') as ChordQuality,
        pattern: settings.guitar3Pattern ?? 'call',
        test: 'guitar3',
      };
    }
    return {
      id: 'guitar' as const,
      root: settings.guitarRoot,
      mode: settings.guitarMode,
      chordType: settings.guitarChordType,
      pattern: settings.guitarPattern,
      test: 'guitar',
    };
  };

  const setGuitarSettings = (
    which: 1 | 2 | 3,
    next: { root: number; mode: 'chords' | 'notes'; chordType: ChordQuality; pattern: string },
  ) => {
    setSettings((previous) => {
      if (which === 1) {
        return { ...previous, guitarRoot: next.root, guitarMode: next.mode, guitarChordType: next.chordType, guitarPattern: next.pattern };
      }
      if (which === 2) {
        return { ...previous, guitar2Root: next.root, guitar2Mode: next.mode, guitar2ChordType: next.chordType, guitar2Pattern: next.pattern };
      }
      return { ...previous, guitar3Root: next.root, guitar3Mode: next.mode, guitar3ChordType: next.chordType, guitar3Pattern: next.pattern };
    });
  };

  const changeGuitarRoot = (which: 1 | 2 | 3, root: number) => {
    const cur = guitarValues(which);
    const delta = root - cur.root;
    setGuitarSettings(which, { ...cur, root });
    updateSteps(cur.id, (steps) =>
      cur.pattern === 'custom' ? transposeSteps(steps, delta) : makeGuitarTrack(root, cur.mode, cur.chordType, cur.pattern),
    );
  };

  const changeGuitarMode = (which: 1 | 2 | 3, mode: 'chords' | 'notes') => {
    const cur = guitarValues(which);
    const preset = defaultGuitarPattern(mode);
    setGuitarSettings(which, { ...cur, mode, pattern: preset });
    updateSteps(cur.id, () => makeGuitarTrack(cur.root, mode, cur.chordType, preset));
  };

  const changeGuitarChordType = (which: 1 | 2 | 3, quality: ChordQuality) => {
    const cur = guitarValues(which);
    setGuitarSettings(which, { ...cur, chordType: quality });
    updateSteps(cur.id, (steps) => {
      if (cur.mode !== 'chords') return steps;
      if (cur.pattern === 'custom') {
        return steps.map((step) => (step.notes ? { ...step, notes: chordNotes(cur.root, quality) } : step));
      }
      return makeGuitarTrack(cur.root, 'chords', quality, cur.pattern);
    });
  };

  const changeGuitarPattern = (which: 1 | 2 | 3, presetId: string) => {
    const cur = guitarValues(which);
    setGuitarSettings(which, { ...cur, pattern: presetId });
    updateSteps(cur.id, () => makeGuitarTrack(cur.root, cur.mode, cur.chordType, presetId));
  };

  /** Добавляет вторую (соло) или третью (бас-гитару) гитару: дорожка появляется с готовым рисунком. */
  const addGuitar = (which: 2 | 3) => {
    const cur = guitarValues(which);
    setSettings((previous) => ({ ...previous, guitarCount: Math.max(previous.guitarCount ?? 1, which) }));
    updateSteps(cur.id, (steps) =>
      activeSteps(steps).length > 0 ? steps : makeGuitarTrackByNumber(settings, which),
    );
    setMix((previous) => ({ ...previous, [cur.id]: { ...previous[cur.id], mute: false } }));
  };

  /** Прячет дополнительную гитару с глаз, ноты остаются в проекте. */
  const removeGuitar = (which: 2 | 3) => {
    const cur = guitarValues(which);
    setSettings((previous) => ({ ...previous, guitarCount: which === 2 ? 1 : 2 }));
    setMix((previous) => ({ ...previous, [cur.id]: { ...previous[cur.id], mute: true } }));
  };

  const changePreset = (track: PresetTrackId, presetId: string) => {
    setKitPresets((previous) => ({ ...previous, [track]: presetId }));
  };

  const renderParamSelect = (
    label: string,
    value: string,
    options: Array<{ id: string; label: string }>,
    onChange: (value: string) => void,
    testId: string,
    customLabel?: string,
  ) => (
    <label className="param-select">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} data-testid={testId}>
        {value === 'custom' && customLabel && (
          <option value="custom" disabled>
            {customLabel}
          </option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  const renderSoundSelect = (id: PresetTrackId) => {
    const presets = SOUND_PRESETS[id];
    const current = presets.find((preset) => preset.id === kitPresets[id]) ?? presets[0];
    return (
      <label className="param-select param-preset" title={current.hint}>
        <span>Звук</span>
        <select
          value={kitPresets[id]}
          onChange={(event) => changePreset(id, event.target.value)}
          data-testid={`preset-${id}`}
          aria-label={`Пресет звука: ${TRACK_META[id].name}`}
        >
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
      </label>
    );
  };

  const renderRow = (id: TrackId) => {
    const meta = TRACK_META[id];
    const steps = pattern[id];
    const activeCount = activeSteps(steps).length;
    const mixEntry = mix[id];
    const muted = mixEntry.mute === true;

    return (
      <div
        className={`seq-row ${meta.kind === 'melodic' ? 'is-melodic' : 'is-drum'} ${muted ? 'is-muted' : ''}`}
        key={id}
        data-track={id}
        data-muted={muted ? 'true' : 'false'}
        style={{ '--track-color': meta.color } as CSSProperties}
      >
        <div className="track-meta">
          <div className="track-title-line">
            <span className="track-dot" />
            <strong>{meta.name}</strong>
            <span className="track-role">{meta.role}</span>
            {activeCount > 0 && <span className="track-active-count">{activeCount}</span>}
            <button
              type="button"
              className={`track-mute ${muted ? 'is-muted' : ''}`}
              onClick={() => updateMix(id, { mute: !muted })}
              aria-pressed={muted}
              aria-label={muted ? `Включить дорожку: ${meta.name}` : `Приглушить дорожку: ${meta.name}`}
              title={muted ? 'Дорожка приглушена. Нажми, чтобы включить звук.' : 'Приглушить дорожку. Паттерн сохранится.'}
              data-testid={`mute-${id}`}
            >
              {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{muted ? 'Вкл' : 'Mute'}</span>
            </button>
          </div>

          {(id === 'kick' || id === 'snare' || id === 'hat' || id === 'bass' || id === 'lead' || isGuitarId(id)) && (
            <div className="track-params">
              {id !== 'guitar2' && id !== 'guitar3' && renderSoundSelect(id)}
              {id === 'bass' && (
                <>
                  {renderParamSelect(
                    'Нота',
                    String(settings.bassRoot),
                    BASS_ROOT_OPTIONS.map((note) => ({ id: String(note), label: midiToName(note) })),
                    (value) => changeBassRoot(Number(value)),
                    'bass-root',
                  )}
                  {renderParamSelect('Паттерн', settings.bassPattern, PATTERN_OPTIONS.bass, changeBassPattern, 'bass-pattern', 'Свой рисунок')}
                </>
              )}
              {id === 'lead' && (
                <>
                  {renderParamSelect(
                    'Нота',
                    String(settings.leadRoot),
                    LEAD_ROOT_OPTIONS.map((note) => ({ id: String(note), label: midiToName(note) })),
                    (value) => changeLeadRoot(Number(value)),
                    'lead-root',
                  )}
                  {renderParamSelect('Паттерн', settings.leadPattern, PATTERN_OPTIONS.lead, changeLeadPattern, 'lead-pattern', 'Свой рисунок')}
                </>
              )}
              {isGuitarId(id) && (() => {
                const which: 1 | 2 | 3 = id === 'guitar' ? 1 : id === 'guitar2' ? 2 : 3;
                const cur = guitarValues(which);
                const rootOptions = which === 3 ? BASS_ROOT_OPTIONS : GUITAR_ROOT_OPTIONS;
                return (
                  <>
                    {renderParamSelect(
                      'Режим',
                      cur.mode,
                      [
                        { id: 'chords', label: 'Аккорды (бой)' },
                        { id: 'notes', label: 'Ноты (рифф)' },
                      ],
                      (value) => changeGuitarMode(which, value === 'notes' ? 'notes' : 'chords'),
                      `${cur.test}-mode`,
                    )}
                    {renderParamSelect(
                      'Нота',
                      String(cur.root),
                      rootOptions.map((note) => ({ id: String(note), label: midiToName(note) })),
                      (value) => changeGuitarRoot(which, Number(value)),
                      `${cur.test}-root`,
                    )}
                    {cur.mode === 'chords' && (
                      <label className="param-select">
                        <span>Аккорд</span>
                        <select
                          value={cur.chordType}
                          onChange={(event) => changeGuitarChordType(which, event.target.value as ChordQuality)}
                          data-testid={`${cur.test}-chord-type`}
                        >
                          {CHORD_TYPES.map((type) => (
                            <option key={type.id} value={type.id}>
                              {type.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {renderParamSelect(
                      'Паттерн',
                      cur.pattern,
                      cur.mode === 'chords' ? PATTERN_OPTIONS.chords : PATTERN_OPTIONS.lead,
                      (value) => changeGuitarPattern(which, value),
                      `${cur.test}-pattern`,
                      'Как в треке',
                    )}
                    {which !== 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm guitar-remove-btn"
                        onClick={() => removeGuitar(which)}
                        data-testid={`${cur.test}-remove`}
                        title="Спрятать эту гитару: ноты останутся в проекте"
                      >
                        Убрать
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {id === 'chords' && (
            <div className="track-params">
              {renderParamSelect(
                'Корень',
                String(settings.chordRoot),
                CHORD_ROOT_OPTIONS.map((note) => ({ id: String(note), label: midiToName(note) })),
                (value) => changeChordRoot(Number(value)),
                'chord-root',
              )}
              <label className="param-select">
                <span>Тип</span>
                <select
                  value={settings.chordPattern === 'custom' ? 'custom' : settings.chordType}
                  onChange={(event) => {
                    if (event.target.value !== 'custom') changeChordType(event.target.value as ChordQuality);
                  }}
                  data-testid="chord-type"
                >
                  {settings.chordPattern === 'custom' && (
                    <option value="custom" disabled>
                      Как в треке
                    </option>
                  )}
                  {CHORD_TYPES.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              {renderParamSelect('Ритм', settings.chordPattern, PATTERN_OPTIONS.chords, changeChordPattern, 'chord-pattern', 'Свой рисунок')}
            </div>
          )}

          {id === 'pad' && (
            <div className="track-params">
              <span className="param-hint">Повторяет аккорд на октаву ниже</span>
            </div>
          )}

          <div className="track-mix">
            <label className="mini-mix" title="Громкость дорожки">
              <Volume1 size={13} />
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(mixEntry.volume * 100)}
                onChange={(event) => updateMix(id, { volume: Number(event.target.value) / 100 })}
                aria-label={`Громкость: ${meta.name}`}
                data-testid={`vol-${id}`}
              />
              <span>{Math.round(mixEntry.volume * 100)}</span>
            </label>
            <label className="mini-mix" title="Панорама: лево — центр — право">
              <MoveHorizontal size={13} />
              <input
                type="range"
                min={-100}
                max={100}
                step={1}
                value={Math.round(mixEntry.pan * 100)}
                onChange={(event) => updateMix(id, { pan: Number(event.target.value) / 100 })}
                aria-label={`Панорама: ${meta.name}`}
                data-testid={`pan-${id}`}
              />
              <span className="pan-value">{formatPan(mixEntry.pan)}</span>
            </label>
          </div>
        </div>

        <div className="seq-groups">
          {[0, 1, 2, 3].map((group) => (
            <div className="seq-group" key={group}>
              {[0, 1, 2, 3].map((offset) => {
                const index = group * 4 + offset;
                const step = steps[index];
                const isNow = stepNow === index;
                let noteLabel = '';
                if (id === 'bass' || id === 'lead' || (isGuitarId(id) && !step.notes?.length)) {
                  noteLabel = step.note !== undefined ? midiToName(step.note) : '';
                } else if (id === 'chords' || id === 'pad' || isGuitarId(id)) {
                  noteLabel = chordNameFromNotes(step.notes);
                }
                return (
                  <button
                    key={index}
                    type="button"
                    className={`step-cell ${step.on ? 'is-on' : 'is-off'} ${isNow ? 'is-now' : ''}`}
                    onClick={() => toggleStep(id, index)}
                    aria-pressed={step.on}
                    aria-label={`${meta.name}, шаг ${index + 1}${noteLabel ? `, ${noteLabel}` : ''}: ${step.on ? 'включён' : 'выключен'}`}
                    data-state={step.on ? 'on' : 'off'}
                    data-testid={`step-${id}-${index}`}
                  >
                    {step.on ? (
                      noteLabel ? (
                        <span className="cell-note">{noteLabel}</span>
                      ) : (
                        <span className="cell-dot" />
                      )
                    ) : (
                      <span className="cell-idle" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="page studio-page">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-muted">Секвенсор · 16 шагов · 4/4</span>
          <h1>
            Студия <span className="text-muted">— твой пульт</span>
          </h1>
          <p className="page-lead">
            Девять дорожек: барабаны, бас, аккорды, лид, пэд и до трёх гитар — ритм, соло и бас-гитара. Клик по клетке включает и выключает шаг: яркая
            клетка звучит, тёмная — молчит. Ещё можно записать голос с микрофона или загрузить свой звук — аудиодорожка
            зазвучит вместе с лу́пом и попадёт в экспорт WAV.
          </p>
        </div>
      </header>

      {loadedLabel && (
        <div className="loaded-banner">
          <Sparkles size={16} />
          <span>
            В секвенсоре: <strong>{loadedLabel}</strong>. Правь клетки, темп, звук и длину лупа — всё слышно сразу.
          </span>
        </div>
      )}

      <div className="studio-layout">
        <div className="studio-main">
          <section className="transport card" aria-label="Управление воспроизведением">
            <div className="transport-main">
              <button
                className={`play-button ${isPlaying ? 'is-playing' : ''}`}
                onClick={togglePlayback}
                aria-pressed={isPlaying}
                data-testid="studio-play"
              >
                {isPlaying ? <Square size={18} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                <span>{isPlaying ? 'Стоп' : 'Играть'}</span>
              </button>
              <div className="beat-dots" aria-hidden="true">
                {[0, 1, 2, 3].map((beat) => (
                  <span key={beat} className={`beat-dot ${currentBeat === beat ? 'is-on' : ''}`}>
                    {beat + 1}
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm transport-download"
                onClick={() => void handleDownload()}
                disabled={exporting}
                data-testid="studio-download"
              >
                <Download size={15} /> {exporting ? 'Готовлю…' : 'Скачать WAV'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm transport-download"
                onClick={handleDownloadMidi}
                data-testid="studio-download-midi"
                title="Сохранить паттерн файлом MIDI для другой музыкальной программы"
              >
                <Download size={15} /> Скачать MIDI
              </button>
              <button
                type="button"
                className={`btn btn-secondary btn-sm transport-drum-only ${drumOnly ? 'is-active' : ''}`}
                onClick={toggleDrumOnly}
                aria-pressed={drumOnly}
                data-testid="drum-only"
                title="Приглушить бас, аккорды, лид, пэд и все гитары — останутся только ударные"
              >
                {drumOnly ? <VolumeX size={15} /> : <Volume2 size={15} />} Только ударные
              </button>
            </div>

            <MixHealth mix={mix} pattern={pattern} active={active} />

            <div className="bpm-control">
              <div className="bpm-readout">
                <span className="bpm-label">Темп</span>
                <strong data-testid="studio-bpm">
                  {bpm} <small>BPM</small>
                </strong>
              </div>
              <div className="bpm-buttons">
                <button
                  className="icon-btn"
                  onClick={() => changeBpm(bpm - 1)}
                  aria-label="Уменьшить темп на 1 BPM"
                  data-testid="bpm-minus"
                >
                  <Minus size={15} />
                </button>
                <input
                  type="range"
                  min={60}
                  max={200}
                  step={1}
                  value={bpm}
                  onChange={(event) => changeBpm(Number(event.target.value))}
                  aria-label="Темп в BPM"
                  data-testid="studio-bpm-range"
                />
                <button
                  className="icon-btn"
                  onClick={() => changeBpm(bpm + 1)}
                  aria-label="Увеличить темп на 1 BPM"
                  data-testid="bpm-plus"
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            <label className="swing-control" title="Сдвиг слабых долей: 0% — ровно, 20–30% — качающе">
              <span className="bpm-label">Свинг</span>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={Math.round(swing * 100)}
                onChange={(event) => setSwing(Number(event.target.value) / 100)}
                aria-label="Свинг в процентах"
                data-testid="studio-swing"
              />
              <strong data-testid="studio-swing-value">{Math.round(swing * 100)}%</strong>
            </label>

            <div className="transport-meter">
              <span>Уровень</span>
              <AudioMeter />
            </div>

            <div className="loop-row">
              <span className="bpm-label">Луп</span>
              <div className="loop-buttons" role="group" aria-label="Длина лупа">
                {LOOP_LENGTHS.map((length) => (
                  <button
                    key={length}
                    type="button"
                    className={`chip-btn ${bars === length ? 'is-active' : ''}`}
                    onClick={() => setBars(length)}
                    aria-pressed={bars === length}
                    data-testid={`loop-${length}`}
                  >
                    {length === 1 ? '1 такт' : `${length} такта`}
                  </button>
                ))}
              </div>
              {bars > 1 && (
                <div className="bar-tabs" role="group" aria-label="Выбор такта для правки">
                  {BAR_LETTERS.slice(0, bars).map((letter, index) => (
                    <button
                      key={letter}
                      type="button"
                      className={`chip-btn bar-chip ${activeBar === index ? 'is-active' : ''} ${
                        isPlaying && playingBar === index ? 'is-playing' : ''
                      }`}
                      onClick={() => setActiveBar(index)}
                      aria-pressed={activeBar === index}
                      data-testid={`bar-edit-${index}`}
                    >
                      Бар {letter}
                    </button>
                  ))}
                </div>
              )}
              <span className="loop-hint">
                {bars === 1
                  ? 'Один такт по кругу. Выбери 2 или 4 такта, чтобы собрать длинный луп.'
                  : `Играют ${bars} такта по кругу. Выбери «Бар», чтобы править его клетки.`}
              </span>
            </div>
            {exportNote && (
              <p className="save-note export-note" role="status" data-testid="studio-export-note">
                <Check size={15} /> {exportNote}
              </p>
            )}
          </section>

          <section className="seq-card card" aria-label="Секвенсор">
            <div className="guitar-add-row" data-testid="guitar-add-row">
              <span>
                <strong>Гитары в проекте: {guitarCount} из 3.</strong> У каждой свои ноты, звук и кнопка Mute — включи или выключи любую.
              </span>
              {guitarCount < 2 && (
                <button type="button" className="btn btn-outline-accent btn-sm" onClick={() => addGuitar(2)} data-testid="add-guitar-2">
                  <Plus size={14} /> Гитара 2 · соло
                </button>
              )}
              {guitarCount < 3 && (
                <button type="button" className="btn btn-outline-accent btn-sm" onClick={() => addGuitar(3)} data-testid="add-guitar-3">
                  <Plus size={14} /> Гитара 3 · бас-гитара
                </button>
              )}
            </div>
            <div className="seq-scroll">
              <div className="seq-inner">
                <div className="seq-head-row">
                  <div className="seq-head-meta">
                    <span className="eyebrow eyebrow-muted">Дорожки</span>
                    <span className="seq-head-hint">горит = звучит · тёмная = выключена · клик переключает</span>
                  </div>
                  <div className="seq-groups">
                    {[0, 1, 2, 3].map((group) => (
                      <div className="seq-group seq-head-group" key={group}>
                        <div className="beat-head">
                          <span>Доля {group + 1}</span>
                          <div className="beat-head-nums">
                            {[0, 1, 2, 3].map((offset) => {
                              const index = group * 4 + offset;
                              return (
                                <span key={offset} className={stepNow === index ? 'is-now' : ''}>
                                  {index + 1}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {TRACK_IDS.filter((id) => (id === 'guitar2' ? guitarCount >= 2 : id === 'guitar3' ? guitarCount >= 3 : true)).map(renderRow)}
              </div>
            </div>
            <div className="seq-foot">
              <span>
                <i className="dot dot-lime" /> Играет по кругу. Клетки, темп, свинг, пресеты и «Mute» работают прямо во время игры.
              </span>
              <span className="seq-foot-muted">
                {settings.bassPattern === 'custom'
                  ? 'Мелодия: свой рисунок из генератора'
                  : `Бас: ${BASS_PRESETS.find((p) => p.id === settings.bassPattern)?.hint ?? ''}`}
              </span>
            </div>
          </section>

          <section className="piano-panel card" aria-label="Клавиатура-пианино" data-testid="piano-panel">
            <div className="piano-head">
              <div>
                <span className="eyebrow eyebrow-muted">Клавиатура-пианино</span>
                <h2>Играй ноты клавишами A–K</h2>
                <p className="piano-lead">
                  Нажимай на клавиатуре <strong>A S D F G H J K</strong> или на клавиши ниже: они играют белую октаву
                  выбранным инструментом. Звук идёт даже когда луп стоит, а во время игры ноты ложатся поверх микса. Когда
                  печатаешь в поле или выбираешь в списке, клавиатура не мешает.
                </p>
              </div>
              <label className="param-select piano-instrument">
                <span>Играть</span>
                <select
                  value={pianoInstrument}
                  onChange={(event) => setPianoInstrument(event.target.value === 'bass' ? 'bass' : 'lead')}
                  data-testid="piano-instrument"
                  aria-label="Чем играть с клавиатуры"
                >
                  <option value="lead">Лидом</option>
                  <option value="bass">Басом</option>
                </select>
              </label>
            </div>
            <div className="piano-keys" role="group" aria-label="Клавиши пианино">
              {PIANO_KEYS.map((item) => {
                const base = pianoInstrument === 'bass' ? settings.bassRoot : settings.leadRoot;
                const noteName = midiToName(base + item.semitone);
                const pressed = pressedKeys.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`piano-key ${pressed ? 'is-pressed' : ''}`}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      playPianoKey(item.key, item.semitone);
                    }}
                    aria-label={`Клавиша ${item.key}, нота ${noteName}`}
                    data-testid={`piano-key-${item.key}`}
                    data-note={String(base + item.semitone)}
                  >
                    <kbd>{item.key}</kbd>
                    <span>{noteName}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <AudioTracks
            clips={audioClips}
            loopSeconds={(Math.max(1, bars) * 4 * 60) / Math.max(40, bpm)}
            bpm={bpm}
            bars={Math.max(1, bars)}
            active={active}
            onAdd={onAddAudioClip}
            onUpdate={onUpdateAudioClip}
            onRemove={onRemoveAudioClip}
            onStartLoop={startLoopIfStopped}
          />

          <StudioSandbox
            templates={templates}
            projects={projects}
            onApplyTemplate={onApplyTemplate}
            onApplyRandom={onApplyRandom}
            onResetDemo={onResetDemo}
            onSaveProject={onSaveProject}
            onLoadProject={onLoadProject}
            onDeleteProject={onDeleteProject}
            onDownloadProject={onDownloadProject}
            onDownloadSavedProject={onDownloadSavedProject}
            onImportProject={onImportProject}
            onImportedError={onImportedError}
          />

          <div className="studio-help card">
            <div>
              <span className="eyebrow eyebrow-muted">Шпаргалка</span>
              <h3>Что делает каждая ручка</h3>
            </div>
            <div className="help-grid">
              <div>
                <strong>Клетки</strong>
                <p>Яркая клетка звучит, тёмная выключена. Клик включает и выключает шаг, в том числе во время игры.</p>
              </div>
              <div>
                <strong>Mute</strong>
                <p>Кнопка на дорожке полностью отключает её звук. Рисунок остаётся: нажми ещё раз — дорожка вернётся.</p>
              </div>
              <div>
                <strong>Звук (пресеты)</strong>
                <p>Варианты бочки, снейра, хэта, баса, лида и гитары (чистый, с перегрузом, акустика). Выбирай на дорожке — звук меняется сразу.</p>
              </div>
              <div>
                <strong>Гитары</strong>
                <p>Основная гитара играет аккорды боем или ноты риффом. Кнопками «Гитара 2 · соло» и «Гитара 3 · бас-гитара» добавляются ещё две дорожки: у каждой свои ноты, режим, нота, паттерн и Mute — они звучат вместе с остальными.</p>
              </div>
              <div>
                <strong>Голос и звук</strong>
                <p>
                  «Записать с микрофона» — голос под луп, старт сам выровняется на долю. «Загрузить звук» — MP3, WAV, OGG
                  или M4A до 5 минут. У дорожки есть волна, старт, обрезка, громкость и Mute; она сохраняется в проекте
                  и попадает в WAV.
                </p>
              </div>
              <div>
                <strong>Луп и свинг</strong>
                <p>Луп — 1, 2 или 4 такта. Свинг сдвигает слабые доли и добавляет грув.</p>
              </div>
              <div>
                <strong>Громкость</strong>
                <p>Ползунок слева внизу дорожки. Начни с баланса: кик и бас громче, лид и пэд тише.</p>
              </div>
              <div>
                <strong>Панорама</strong>
                <p>Ползунок справа. Кик, бас и снейр — в центре, хэт и аккорды можно развести в стороны.</p>
              </div>
              <div>
                <strong>Паттерн и нота</strong>
                <p>Готовые ритмы для баса, аккордов и лида. «Пусто» очищает дорожку, «Нота» меняет высоту.</p>
              </div>
              <div>
                <strong>Проекты</strong>
                <p>Сохраняй свои паттерны в браузере и загружай их обратно. «Случайный паттерн» и шаблоны дают новую идею.</p>
              </div>
            </div>
          </div>
        </div>

        <PracticePanel snapshot={tasks.snapshot} completed={tasks.completed} onComplete={tasks.onComplete} />
      </div>
    </div>
  );
}
