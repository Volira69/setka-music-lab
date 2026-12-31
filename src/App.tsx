import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { BookOpen, Gamepad2, ListChecks, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react';
import { engine } from './audio/engine';
import type {
  GeneratedSong,
  KitPresetIds,
  Pattern,
  StudioAudioClip,
  StudioAudioClipRuntime,
  StudioMelodicSettings,
  StudioSnapshot,
  TrackId,
  TrackMix,
  VocalPracticeResult,
} from './types';
import {
  DEFAULT_KIT_PRESET_IDS,
  DEFAULT_STUDIO_BPM,
  DEFAULT_STUDIO_SETTINGS,
  STUDIO_TEMPLATES,
  TRACK_IDS,
  buildStudioPattern,
  makeRandomPattern,
  type StudioTemplate,
} from './music/theory';
import { LESSONS } from './music/lessons';
import { PRACTICE_TASKS } from './music/tasks';
import { readStorage, writeStorage } from './lib/storage';
import {
  cloneDefaultMix,
  clonePattern,
  loadProjects,
  normalizeAudioClips,
  normalizeKitPresets,
  normalizeMix,
  normalizeSettings,
  saveProjects,
  buildProjectFile,
  projectFileName,
  type StudioProject,
} from './lib/studioProjects';
import { clipMetaOf, computePeaks, getClipBlob } from './lib/audioStore';
import { downloadBlob } from './audio/wav';
import { Lessons } from './pages/Lessons';
import { Studio } from './pages/Studio';
import { Generator } from './pages/Generator';
import { Tasks } from './pages/Tasks';
import { Game } from './pages/Game';

type TabId = 'lessons' | 'practice' | 'studio' | 'generator' | 'game';

const LESSONS_KEY = 'setka.lessons.v1';
const TASKS_KEY = 'setka.practice.v1';
const AUDIO_CLIPS_KEY = 'setka.audioClips.v1';
const VOCAL_KEY = 'setka.vocal.v1';

interface TabDef {
  id: TabId;
  label: string;
  icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: 'lessons', label: 'Уроки', icon: BookOpen },
  { id: 'practice', label: 'Практика', icon: ListChecks },
  { id: 'studio', label: 'Студия', icon: SlidersHorizontal },
  { id: 'generator', label: 'Генератор', icon: Sparkles },
  { id: 'game', label: 'Игра', icon: Gamepad2 },
];

function readStringArray(key: string, allowed: string[]): string[] {
  const raw = readStorage<unknown>(key, []);
  if (!Array.isArray(raw)) return [];
  const allowedSet = new Set(allowed);
  return raw.filter((item): item is string => typeof item === 'string' && allowedSet.has(item));
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function App() {
  const [tab, setTab] = useState<TabId>('lessons');
  const [completedLessons, setCompletedLessons] = useState<string[]>(() =>
    readStringArray(
      LESSONS_KEY,
      LESSONS.map((lesson) => lesson.id),
    ),
  );
  const [vocalProgress, setVocalProgress] = useState<Record<string, VocalPracticeResult>>(() => {
    const raw = readStorage<unknown>(VOCAL_KEY, {});
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const result: Record<string, VocalPracticeResult> = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      const entry = value as Partial<VocalPracticeResult> | null;
      if (!entry || typeof entry.bestMs !== 'number' || typeof entry.attempts !== 'number') continue;
      result[id] = {
        bestMs: Math.max(0, entry.bestMs),
        attempts: Math.max(1, Math.round(entry.attempts)),
        passed: entry.passed === true,
        lastAt: typeof entry.lastAt === 'number' ? entry.lastAt : 0,
      };
    }
    return result;
  });
  const [completedTasks, setCompletedTasks] = useState<string[]>(() =>
    readStringArray(
      TASKS_KEY,
      PRACTICE_TASKS.map((task) => task.id),
    ),
  );

  /* --- состояние студии --- */
  const [patterns, setPatterns] = useState<Pattern[]>(() => [buildStudioPattern(DEFAULT_STUDIO_SETTINGS)]);
  const [bars, setBarsState] = useState(1);
  const [activeBar, setActiveBarState] = useState(0);
  const [bpm, setBpm] = useState<number>(DEFAULT_STUDIO_BPM);
  const [settings, setSettings] = useState<StudioMelodicSettings>(() => ({ ...DEFAULT_STUDIO_SETTINGS }));
  const [mix, setMix] = useState<Record<TrackId, TrackMix>>(cloneDefaultMix);
  const [swing, setSwing] = useState(0);
  const [kitPresets, setKitPresets] = useState<KitPresetIds>({ ...DEFAULT_KIT_PRESET_IDS });
  const [loadedLabel, setLoadedLabel] = useState<string | null>(null);
  const [loadNonce, setLoadNonce] = useState(0);
  const [fromGenerator, setFromGenerator] = useState(false);
  const [projects, setProjects] = useState<StudioProject[]>(loadProjects);
  const [audioClips, setAudioClips] = useState<StudioAudioClipRuntime[]>(() =>
    normalizeAudioClips(readStorage<unknown>(AUDIO_CLIPS_KEY, [])).map((clip) => ({ ...clip, buffer: null, peaks: [] })),
  );
  const hydrateToken = useRef(0);

  const safeBar = Math.min(activeBar, patterns.length - 1);
  const pattern = patterns[safeBar] ?? patterns[0];

  useEffect(() => {
    writeStorage(LESSONS_KEY, completedLessons);
  }, [completedLessons]);

  useEffect(() => {
    writeStorage(TASKS_KEY, completedTasks);
  }, [completedTasks]);

  useEffect(() => {
    writeStorage(VOCAL_KEY, vocalProgress);
  }, [vocalProgress]);

  // Метаданные аудиодорожек держим в localStorage; сами звуки — в IndexedDB.
  useEffect(() => {
    writeStorage(AUDIO_CLIPS_KEY, audioClips.map(clipMetaOf));
  }, [audioClips]);

  /** Достаёт звуки клипов из IndexedDB и декодирует их для плеера и экспорта. */
  const hydrateAudioClips = (metas: StudioAudioClip[]) => {
    const token = ++hydrateToken.current;
    for (const meta of metas) {
      void getClipBlob(meta.id)
        .then(async (blob) => {
          if (!blob || token !== hydrateToken.current) return;
          const buffer = await engine.decodeAudioBlob(blob);
          if (token !== hydrateToken.current) return;
          setAudioClips((previous) =>
            previous.map((clip) =>
              clip.id === meta.id
                ? {
                    ...clip,
                    buffer,
                    peaks: computePeaks(buffer),
                    duration: buffer.duration,
                    trimEnd: Math.min(clip.trimEnd, buffer.duration),
                    trimStart: Math.min(clip.trimStart, Math.max(0, buffer.duration - 0.05)),
                  }
                : clip,
            ),
          );
        })
        .catch(() => undefined);
    }
  };

  useEffect(() => {
    hydrateAudioClips(audioClips.map(clipMetaOf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // При смене вкладки останавливаем звук: урок, луп и трек не должны играть одновременно.
  useEffect(() => {
    engine.stop();
    window.scrollTo(0, 0);
  }, [tab]);

  const studioSnapshot = useMemo<StudioSnapshot>(
    () => ({
      pattern,
      bpm,
      settings,
      patterns,
      bars,
      activeBar: safeBar,
      swing,
      mix,
      kitPresets,
      fromGenerator,
      projectCount: projects.length,
    }),
    [pattern, bpm, settings, patterns, bars, safeBar, swing, mix, kitPresets, fromGenerator, projects.length],
  );

  const lessonsDone = completedLessons.length;
  const tasksDone = completedTasks.length;

  const handleTabChange = (next: TabId) => {
    if (next === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTab(next);
  };

  const toggleLesson = (id: string) => {
    setCompletedLessons((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  };

  const handleVocalResult = (lessonId: string, goodMs: number) => {
    setVocalProgress((previous) => {
      const prev = previous[lessonId];
      return {
        ...previous,
        [lessonId]: {
          bestMs: Math.max(prev?.bestMs ?? 0, goodMs),
          attempts: (prev?.attempts ?? 0) + 1,
          passed: true,
          lastAt: Date.now(),
        },
      };
    });
  };

  const completeTask = (id: string) => {
    setCompletedTasks((previous) => (previous.includes(id) ? previous : [...previous, id]));
  };

  const openStudio = () => handleTabChange('studio');

  const applyPatternUpdate: Dispatch<SetStateAction<Pattern>> = (updater) => {
    setPatterns((previous) =>
      previous.map((item, index) => {
        if (index !== Math.min(activeBar, previous.length - 1)) return item;
        return typeof updater === 'function' ? (updater as (prev: Pattern) => Pattern)(item) : updater;
      }),
    );
  };

  const changeBars = (next: number) => {
    const count = Math.max(1, Math.min(4, Math.round(next)));
    setPatterns((previous) => {
      const list = [...previous];
      while (list.length < count) list.push(clonePattern(list[0]));
      return list.slice(0, count);
    });
    setBarsState(count);
    setActiveBarState((previous) => Math.min(previous, count - 1));
  };

  const changeActiveBar = (index: number) => {
    setActiveBarState(Math.max(0, Math.min(patterns.length - 1, index)));
  };

  const resetMix = () => setMix(cloneDefaultMix());

  const applyTemplate = (template: StudioTemplate) => {
    setPatterns([clonePattern(template.pattern)]);
    setBarsState(1);
    setActiveBarState(0);
    setBpm(template.bpm);
    setSettings(normalizeSettings(template.settings));
    setSwing(template.swing);
    setKitPresets({ ...template.kitPresets });
    resetMix();
    setFromGenerator(false);
    setLoadedLabel(`Шаблон «${template.label}»`);
    setLoadNonce((value) => value + 1);
  };

  const applyRandom = () => {
    const random = makeRandomPattern();
    setPatterns([random.pattern]);
    setBarsState(1);
    setActiveBarState(0);
    setBpm(random.bpm);
    setSettings(normalizeSettings(random.settings));
    setSwing(random.swing);
    setKitPresets({ ...random.kitPresets });
    resetMix();
    setFromGenerator(false);
    setLoadedLabel(`Случайный паттерн · ${random.bpm} BPM`);
    setLoadNonce((value) => value + 1);
  };

  const handleLoadGenerated = (song: GeneratedSong, sectionIndex: number, barIndex: number, switchTab: boolean) => {
    const section = song.sections[sectionIndex];
    if (!section) return;
    const barPattern = section.patterns[barIndex % section.patterns.length];
    setPatterns([clonePattern(barPattern)]);
    setBarsState(1);
    setActiveBarState(0);
    setBpm(song.bpm);
    const guitarSample = barPattern.guitar?.find((step) => step.on);
    setSettings(normalizeSettings({
      ...DEFAULT_STUDIO_SETTINGS,
      bassPattern: 'custom',
      chordPattern: 'custom',
      leadPattern: 'custom',
      guitarPattern: 'custom',
      guitarMode: guitarSample?.notes && guitarSample.notes.length > 0 ? 'chords' : 'notes',
    }));
    setSwing(song.swing);
    resetMix();
    setFromGenerator(true);
    setLoadedLabel(`${song.title} · ${section.name}, бар ${(barIndex % section.patterns.length) + 1}`);
    setLoadNonce((value) => value + 1);
    if (switchTab) handleTabChange('studio');
  };

  const resetStudioDemo = () => {
    hydrateToken.current += 1;
    setAudioClips([]);
    setPatterns([buildStudioPattern(DEFAULT_STUDIO_SETTINGS)]);
    setBarsState(1);
    setActiveBarState(0);
    setBpm(DEFAULT_STUDIO_BPM);
    setSettings({ ...DEFAULT_STUDIO_SETTINGS });
    setSwing(0);
    setKitPresets({ ...DEFAULT_KIT_PRESET_IDS });
    resetMix();
    setFromGenerator(false);
    setLoadedLabel(null);
    setLoadNonce((value) => value + 1);
  };

  const handleSaveProject = (title: string) => {
    const entry: StudioProject = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      title: title.trim() || 'Мой бит',
      savedAt: Date.now(),
      bpm,
      swing,
      bars,
      settings: { ...settings },
      patterns: patterns.map(clonePattern),
      mix: Object.fromEntries(TRACK_IDS.map((id) => [id, { ...mix[id] }])) as Record<TrackId, TrackMix>,
      kitPresets: { ...kitPresets },
      audioClips: audioClips.map(clipMetaOf),
    };
    const next = [entry, ...projects].slice(0, 8);
    setProjects(next);
    saveProjects(next);
  };

  /** Снимок текущего состояния студии для сохранения или файла .json. */
  const currentProject = (title: string): StudioProject => ({
    id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    title: title.trim() || 'Мой бит',
    savedAt: Date.now(),
    bpm,
    swing,
    bars,
    settings: { ...settings },
    patterns: patterns.map(clonePattern),
    mix: Object.fromEntries(TRACK_IDS.map((id) => [id, { ...mix[id] }])) as Record<TrackId, TrackMix>,
    kitPresets: { ...kitPresets },
    audioClips: audioClips.map(clipMetaOf),
  });

  const downloadProject = (project: StudioProject) => {
    const payload = buildProjectFile(project);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, projectFileName(project.title));
  };

  const handleDownloadCurrentProject = (title: string) => {
    downloadProject(currentProject(title));
  };

  const handleDownloadSavedProject = (project: StudioProject) => {
    downloadProject(project);
  };

  const handleImportProject = (project: StudioProject) => {
    const entry: StudioProject = {
      ...project,
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      savedAt: Date.now(),
    };
    const next = [entry, ...projects].slice(0, 8);
    setProjects(next);
    saveProjects(next);
    handleLoadProject(entry);
    setLoadedLabel(`Файл «${entry.title}»`);
  };

  const handleLoadProject = (project: StudioProject) => {
    const list = project.patterns.map(clonePattern);
    const count = Math.max(1, Math.min(4, project.bars || list.length));
    setPatterns(list.slice(0, count));
    setBarsState(count);
    setActiveBarState(0);
    setBpm(project.bpm);
    setSettings(normalizeSettings(project.settings));
    setSwing(project.swing ?? 0);
    setKitPresets(normalizeKitPresets(project.kitPresets));
    setMix(normalizeMix(project.mix));
    const metas = normalizeAudioClips(project.audioClips);
    setAudioClips(metas.map((clip) => ({ ...clip, buffer: null, peaks: [] })));
    hydrateAudioClips(metas);
    setFromGenerator(false);
    setLoadedLabel(`Проект «${project.title}»`);
    setLoadNonce((value) => value + 1);
  };

  const handleDeleteProject = (id: string) => {
    const next = projects.filter((item) => item.id !== id);
    setProjects(next);
    saveProjects(next);
  };

  /* --- аудиодорожки студии --- */

  const addAudioClip = (clip: StudioAudioClipRuntime) => {
    setAudioClips((previous) => [...previous, clip]);
  };

  const updateAudioClip = (id: string, patch: Partial<StudioAudioClip>) => {
    setAudioClips((previous) => previous.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)));
  };

  const removeAudioClip = (id: string) => {
    setAudioClips((previous) => previous.filter((clip) => clip.id !== id));
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <button className="brand" onClick={() => handleTabChange('lessons')} aria-label="Сетка — на главную">
            <BrandMark />
            <span className="brand-text">
              <strong>СЕТКА</strong>
              <small>первый бит</small>
            </span>
          </button>
          <nav className="main-nav" aria-label="Разделы">
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              const badge =
                item.id === 'lessons'
                  ? `${lessonsDone}/${LESSONS.length}`
                  : item.id === 'practice'
                    ? `${tasksDone}/${PRACTICE_TASKS.length}`
                    : null;
              return (
                <button
                  key={item.id}
                  className={`nav-tab ${active ? 'is-active' : ''}`}
                  onClick={() => handleTabChange(item.id)}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`tab-${item.id}`}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                  {badge && <small>{badge}</small>}
                </button>
              );
            })}
          </nav>
          <span className="offline-pill" title="Звук синтезируется в браузере, интернет не нужен">
            <i /> звук в браузере
          </span>
        </div>
      </header>

      <main className="app-main">
        <div className="tab-panel" hidden={tab !== 'lessons'}>
          <Lessons
            active={tab === 'lessons'}
            completed={completedLessons}
            onToggleComplete={toggleLesson}
            onOpenStudio={openStudio}
            vocalProgress={vocalProgress}
            onVocalResult={handleVocalResult}
            audioClips={audioClips}
            onAddAudioClip={addAudioClip}
            onUpdateAudioClip={updateAudioClip}
            onRemoveAudioClip={removeAudioClip}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'practice'}>
          <Tasks snapshot={studioSnapshot} completed={completedTasks} onComplete={completeTask} onOpenStudio={openStudio} />
        </div>
        <div className="tab-panel" hidden={tab !== 'studio'}>
          <Studio
            pattern={pattern}
            setPattern={applyPatternUpdate}
            patterns={patterns}
            bars={bars}
            setBars={changeBars}
            activeBar={safeBar}
            setActiveBar={changeActiveBar}
            bpm={bpm}
            setBpm={setBpm}
            settings={settings}
            setSettings={setSettings}
            mix={mix}
            setMix={setMix}
            swing={swing}
            setSwing={setSwing}
            kitPresets={kitPresets}
            setKitPresets={setKitPresets}
            loadedLabel={loadedLabel}
            loadNonce={loadNonce}
            onResetDemo={resetStudioDemo}
            templates={STUDIO_TEMPLATES}
            onApplyTemplate={applyTemplate}
            onApplyRandom={applyRandom}
            projects={projects}
            onSaveProject={handleSaveProject}
            onLoadProject={handleLoadProject}
            onDeleteProject={handleDeleteProject}
            onDownloadProject={handleDownloadCurrentProject}
            onDownloadSavedProject={handleDownloadSavedProject}
            onImportProject={handleImportProject}
            onImportedError={() => setLoadedLabel(null)}
            tasks={{ snapshot: studioSnapshot, completed: completedTasks, onComplete: completeTask }}
            audioClips={audioClips}
            onAddAudioClip={addAudioClip}
            onUpdateAudioClip={updateAudioClip}
            onRemoveAudioClip={removeAudioClip}
            active={tab === 'studio'}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'generator'}>
          <Generator onLoadInStudio={handleLoadGenerated} />
        </div>
        <div className="tab-panel" hidden={tab !== 'game'}>
          <Game
            active={tab === 'game'}
            audioClips={audioClips}
            onAddAudioClip={addAudioClip}
            onUpdateAudioClip={updateAudioClip}
            onRemoveAudioClip={removeAudioClip}
          />
        </div>
      </main>

      <footer className="app-footer">
        <div className="footer-inner">
          <span>
            <strong>Сетка</strong> · первый бит без музыкальной школы
          </span>
          <span>Уроки · секвенсор · генератор по запросу. Звук — Web Audio API, без сэмплов и аккаунтов.</span>
        </div>
      </footer>
    </div>
  );
}

