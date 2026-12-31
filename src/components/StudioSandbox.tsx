import { useRef, useState, type ChangeEvent } from 'react';
import { Bookmark, Check, Dices, Download, FolderOpen, RotateCcw, Trash2, Upload, Wand2 } from 'lucide-react';
import type { StudioTemplate } from '../music/theory';
import type { StudioProject } from '../lib/studioProjects';
import { MAX_PROJECTS, parseProjectFile } from '../lib/studioProjects';

interface StudioSandboxProps {
  templates: StudioTemplate[];
  projects: StudioProject[];
  onApplyTemplate: (template: StudioTemplate) => void;
  onApplyRandom: () => void;
  onResetDemo: () => void;
  onSaveProject: (title: string) => void;
  onLoadProject: (project: StudioProject) => void;
  onDeleteProject: (id: string) => void;
  onDownloadProject: (title: string) => void;
  onDownloadSavedProject: (project: StudioProject) => void;
  onImportProject: (project: StudioProject) => void;
  onImportedError?: () => void;
}

function formatDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

/** Песочница студии: заготовки, случайный паттерн и свои проекты. */
export function StudioSandbox({
  templates,
  projects,
  onApplyTemplate,
  onApplyRandom,
  onResetDemo,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onDownloadProject,
  onDownloadSavedProject,
  onImportProject,
}: StudioSandboxProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const [importNote, setImportNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [title, setTitle] = useState('Мой бит');
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) {
        setImportNote({ ok: false, text: 'Файл слишком большой для проекта «Сетки» (больше 2 МБ).' });
        return;
      }
      const project = parseProjectFile(await file.text());
      if (!project) {
        setImportNote({ ok: false, text: 'Это не файл проекта «Сетки»: нужен .json, скачанный кнопкой «Скачать».' });
        return;
      }
      onImportProject(project);
      setTitle(project.title);
      setImportNote({ ok: true, text: `Проект «${project.title}» загружен из файла и открыт в студии.` });
      window.setTimeout(() => setImportNote(null), 5000);
    } catch {
      setImportNote({ ok: false, text: 'Не удалось прочитать файл. Проверь, что это .json проекта «Сетки».' });
    }
  };

  const handleSave = () => {
    const name = title.trim() || 'Мой бит';
    onSaveProject(name);
    setSavedNote(
      projects.length >= MAX_PROJECTS
        ? `Проект «${name}» сохранён. Самый старый проект удалён: хранится до ${MAX_PROJECTS} проектов.`
        : `Проект «${name}» сохранён в этом браузере.`,
    );
    window.setTimeout(() => setSavedNote(null), 4000);
  };

  return (
    <section className="sandbox card" aria-label="Песочница студии" data-testid="studio-sandbox">
      <div className="sandbox-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Wand2 size={13} /> Песочница
          </span>
          <h2>Шаблоны, случайный бит и свои проекты</h2>
        </div>
        <div className="sandbox-quick">
          <button type="button" className="btn btn-outline-accent btn-sm" onClick={onApplyRandom} data-testid="studio-random">
            <Dices size={15} /> Случайный паттерн
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onResetDemo} data-testid="studio-reset">
            <RotateCcw size={15} /> Демо-бит
          </button>
        </div>
      </div>

      <div className="sandbox-block">
        <span className="sandbox-label">Готовые заготовки — нажми, чтобы загрузить в секвенсор</span>
        <div className="template-row">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              className="template-chip"
              onClick={() => onApplyTemplate(template)}
              title={template.hint}
              data-testid={`template-${template.id}`}
            >
              <strong>{template.label}</strong>
              <small>{template.hint}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="sandbox-block">
        <span className="sandbox-label">Свои проекты — хранятся в этом браузере ({projects.length}/{MAX_PROJECTS})</span>
        <div className="project-save-row">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={40}
            placeholder="Название проекта"
            aria-label="Название проекта"
            data-testid="project-title"
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSave} data-testid="project-save">
            <Bookmark size={15} /> Сохранить проект
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onDownloadProject(title.trim() || 'Мой бит')}
            title="Скачать текущий проект файлом .json: настройки, дорожки и ноты"
            data-testid="project-download"
          >
            <Download size={15} /> Скачать
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => importRef.current?.click()}
            title="Открыть файл проекта .json обратно в студии"
            data-testid="project-import"
          >
            <Upload size={15} /> Загрузить
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden-file"
            onChange={(event) => void handleImportFile(event)}
            aria-label="Загрузить файл проекта .json"
            data-testid="project-import-input"
            tabIndex={-1}
          />
        </div>
        <p className="project-file-hint">
          «Скачать» сохраняет текущий проект на компьютер файлом <code>.json</code> — с темпом, дорожками, нотами, миксом и
          пресетами. «Загрузить» открывает такой файл обратно. Записи микрофона и загруженные звуки в JSON не входят: они
          остаются в браузере.
        </p>
        {importNote && (
          <p className={`save-note ${importNote.ok ? '' : 'is-error'}`} role={importNote.ok ? 'status' : 'alert'} data-testid="project-import-note">
            <Check size={15} /> {importNote.text}
          </p>
        )}
        {savedNote && (
          <p className="save-note" role="status">
            <Check size={15} /> {savedNote}
          </p>
        )}
        {projects.length === 0 ? (
          <p className="project-empty">
            Пока пусто. Собери паттерн, задай имя и нажми «Сохранить проект» — вернёшься к нему в любой момент.
          </p>
        ) : (
          <div className="project-list" data-testid="project-list">
            {projects.map((project) => (
              <div className="project-item" key={project.id} data-testid={`project-${project.id}`}>
                <div className="project-info">
                  <strong>{project.title}</strong>
                  <small>
                    {project.bpm} BPM · {project.bars} {project.bars === 1 ? 'такт' : 'такта'} · {formatDate(project.savedAt)}
                  </small>
                </div>
                <div className="project-actions">
                  <button
                    type="button"
                    className="icon-btn icon-btn-dark"
                    onClick={() => onLoadProject(project)}
                    title="Открыть проект"
                    aria-label={`Открыть проект ${project.title}`}
                    data-testid={`project-load-${project.id}`}
                  >
                    <FolderOpen size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-dark"
                    onClick={() => onDownloadSavedProject(project)}
                    title="Скачать проект файлом .json"
                    aria-label={`Скачать проект ${project.title} файлом JSON`}
                    data-testid={`project-download-${project.id}`}
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-dark icon-btn-danger"
                    onClick={() => onDeleteProject(project.id)}
                    title="Удалить проект"
                    aria-label={`Удалить проект ${project.title}`}
                    data-testid={`project-delete-${project.id}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
