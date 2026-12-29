import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, MenuButton, Notice, SegmentedControl } from '../design/components';
import { fetchScenarios } from '../net/api';
import { translateDynamic } from '../ui/format';
import { loadModel } from './download';
import { PlantScene, type CameraMode } from './PlantScene';
import { sceneQualities, type SceneQuality } from './quality';
import './scene.css';

export interface SceneViewProps {
  scenarioId: string;
  onToggleFullscreen: () => void;
}

type Status = { kind: 'loading'; fraction: number } | { kind: 'ready' } | { kind: 'failed' };

/** Planta em 3D (T20, Etapa 14A): cena, carregamento, câmera e a lista de lugares. */
export default function SceneView({ scenarioId, onToggleFullscreen }: SceneViewProps) {
  const { t, i18n } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<PlantScene | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading', fraction: 0 });
  const [mode, setMode] = useState<CameraMode>('walk');
  const [attempt, setAttempt] = useState(0);
  const [quality, setQuality] = useState<SceneQuality>('auto');
  const [top, setTop] = useState(0);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const abort = new AbortController();
    let plant: PlantScene | null = null;

    async function open(target: HTMLCanvasElement) {
      const scenarios = await fetchScenarios(abort.signal);
      const model = scenarios.find((s) => s.id === scenarioId)?.model;
      if (!model) throw new Error(`Cenário sem modelo 3D: ${scenarioId}`);
      const data = await loadModel(
        model.url,
        model.bytes,
        (fraction) => setStatus({ kind: 'loading', fraction }),
        abort.signal,
      );
      plant = new PlantScene(target);
      await plant.load(data);
      if (abort.signal.aborted) return;
      setScene(plant);
      setQuality(plant.quality);
      setStatus({ kind: 'ready' });
    }

    open(element).catch((error: unknown) => {
      if (abort.signal.aborted) return;
      console.error(error);
      plant?.dispose();
      plant = null;
      setStatus({ kind: 'failed' });
    });
    return () => {
      abort.abort();
      plant?.dispose();
      setScene(null);
    };
  }, [scenarioId, attempt]);

  // A cena vai até o fim da janela, comece ela onde começar (com ou sem faixa de alarmes em cima).
  useEffect(() => {
    const frame = canvas.current?.parentElement;
    if (!frame) return;
    const measure = () => setTop(Math.round(frame.getBoundingClientRect().top + window.scrollY));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  function changeMode(next: CameraMode) {
    setMode(next);
    scene?.setMode(next);
    canvas.current?.focus();
  }

  const places = (scene?.views ?? [])
    .map(({ id }) => ({ id, name: translateDynamic(t, `scene.places.${scenarioId}.${id}`, id) }))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language));
  const percent = status.kind === 'loading' ? Math.round(status.fraction * 100) : 100;

  return (
    <div
      className="scene"
      style={{ '--scene-top': `${top}px` } as CSSProperties}
      data-status={status.kind}
      data-testid="scene"
    >
      <canvas
        // Um canvas novo a cada tentativa: o anterior pode ter perdido o contexto da placa de vídeo.
        key={attempt}
        ref={canvas}
        className="scene__canvas"
        tabIndex={0}
        role="application"
        aria-label={t('scene.canvasLabel')}
        data-testid="scene-canvas"
        onKeyDown={(event) => {
          if (event.code === 'KeyF' && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault();
            onToggleFullscreen();
          }
        }}
      />

      {status.kind === 'loading' && (
        <div className="scene__cover">
          <p className="scene__status" role="status">
            {percent < 100 ? t('scene.loading', { percent }) : t('scene.preparing')}
          </p>
          <progress className="scene__progress" max={100} value={percent} aria-hidden="true" />
        </div>
      )}
      {status.kind === 'failed' && (
        <div className="scene__cover">
          <Notice
            live="alert"
            title={t('scene.failed')}
            actions={
              <Button
                size="sm"
                data-testid="scene-retry"
                onClick={() => {
                  setStatus({ kind: 'loading', fraction: 0 });
                  setMode('walk');
                  setAttempt((n) => n + 1);
                }}
              >
                {t('scene.retry')}
              </Button>
            }
          >
            {null}
          </Notice>
        </div>
      )}

      {scene && status.kind === 'ready' && (
        <>
          <div className="scene__tools">
            <SegmentedControl
              label={t('scene.camera')}
              value={mode}
              options={[
                { value: 'walk', label: t('scene.walk'), testId: 'camera-walk' },
                { value: 'orbit', label: t('scene.orbit'), testId: 'camera-orbit' },
              ]}
              onChange={changeMode}
            />
            <MenuButton
              size="sm"
              className="scene__places"
              data-testid="scene-go-to"
              items={places.map(({ id, name }) => ({
                id,
                label: name,
                hint: /\d/.test(id) ? id : undefined,
                testId: `go-to-${id}`,
                onSelect: () => {
                  scene.goTo(id);
                  // Depois de o menu devolver o foco ao botão: dali já se anda.
                  requestAnimationFrame(() => canvas.current?.focus());
                },
              }))}
            >
              {t('scene.goTo')}
            </MenuButton>
            <MenuButton
              size="sm"
              data-testid="scene-quality"
              items={sceneQualities.map((id) => ({
                id,
                label: t(`scene.quality.${id}`),
                testId: `quality-${id}`,
                onSelect: () => {
                  scene.setQuality(id);
                  setQuality(id);
                },
              }))}
            >
              {t('scene.quality.label', { quality: t(`scene.quality.${quality}`) })}
            </MenuButton>
          </div>
          <SceneHelp mode={mode} />
        </>
      )}
    </div>
  );
}

/** Teclas da cena, no canto (o leitor de tela já as ouve no nome do canvas). */
function SceneHelp({ mode }: { mode: CameraMode }) {
  const { t } = useTranslation();
  if (mode === 'orbit') {
    return (
      <p className="scene__help" aria-hidden="true">
        {t('scene.help.orbit')}
      </p>
    );
  }
  const keys = [
    { keys: ['W', 'A', 'S', 'D'], text: t('scene.help.move') },
    { keys: ['←', '↑', '↓', '→'], text: t('scene.help.look') },
    { keys: ['Shift'], text: t('scene.help.run') },
    { keys: [t('scene.help.space')], text: t('scene.help.jump') },
    { keys: ['Z'], text: t('scene.help.zoom') },
    { keys: ['M'], text: t('scene.help.release') },
  ];
  return (
    <div className="scene__help" aria-hidden="true">
      <span>{t('scene.help.walk')}</span>
      {keys.map((item) => (
        <span key={item.text}>
          {item.keys.map((key) => (
            <kbd key={key} className="scene__key">
              {key}
            </kbd>
          ))}{' '}
          {item.text}
        </span>
      ))}
    </div>
  );
}
