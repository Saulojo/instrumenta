import { Pause, Play } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../design/components';
import { cx } from '../../design/components/cx';
import { prefersReducedMotion, useSeen } from './useSeen';

const steps = ['measure', 'carry', 'decide', 'act'] as const;

/** O trecho que o sinal percorre em cada passo, no desenho de 480 × 360. */
const trails = ['M105 130 V78', 'M133 50 H250', 'M330 50 H415 V130', 'M415 220 V340 H60 V314'];

/** Tempo em cada passo quando a volta toca sozinha. */
export const stepMs = 3500;

/**
 * O caminho de um sinal pela malha, passo a passo. Toca uma volta quando aparece na tela e para; daí em diante, quem
 * manda é a pessoa. É uma ilustração fixa, sem valores: a planta de verdade só existe no servidor (D01).
 */
export function SignalLoop() {
  const { t } = useTranslation();
  const id = useId();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ref] = useSeen<HTMLDivElement>(() => {
    if (!prefersReducedMotion()) setPlaying(true);
  });

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (step < steps.length - 1) setStep(step + 1);
      else setPlaying(false);
    }, stepMs);
    return () => clearTimeout(timer);
  }, [playing, step]);

  const on = (index: number) => step === index && 'about-loop__node--on';
  return (
    <div className="about-loop" ref={ref}>
      <svg className="about-loop__drawing" viewBox="0 0 480 360" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-drum`}>
            <rect x="25" y="130" width="160" height="90" rx="45" />
          </clipPath>
        </defs>
        {/* Ligações: em cinza, e em destaque até onde o sinal já chegou. */}
        {trails.map((trail) => (
          <path key={trail} className="ui-sym__line" d={trail} />
        ))}
        {trails.map((trail, index) => (
          <path
            key={trail}
            className={cx('about-loop__trail', index <= step && 'about-loop__trail--on')}
            d={trail}
            pathLength={1}
          />
        ))}
        {/* Água: entra pela válvula e sobe para o tubulão. */}
        <path className="ui-sym__line" d="M0 300 H105 V220" />
        <g className={cx('about-loop__node', on(3))}>
          <path d="M40 286 V314 L80 286 V314 Z" />
        </g>
        <g clipPath={`url(#${id}-drum)`}>
          <rect className="about-loop__drum" x="25" y="130" width="160" height="90" />
          <rect
            className={cx(
              'ui-sym__water about-loop__water',
              step === 3 && 'about-loop__water--high',
            )}
            x="25"
            y="182"
            width="160"
            height="90"
          />
        </g>
        <rect className="about-loop__outline" x="25" y="130" width="160" height="90" rx="45" />
        {/* Transmissor de nível */}
        <g className={cx('about-loop__node', on(0))}>
          <circle cx="105" cy="50" r="28" />
          <text className="about-loop__tag" x="105" y="56">
            {t('about.loop.transmitter')}
          </text>
        </g>
        {/* Registradores Modbus */}
        <g className={cx('about-loop__node', on(1))}>
          {[250, 270, 290, 310].map((x) => (
            <rect key={x} x={x} y="32" width="20" height="36" />
          ))}
        </g>
        {/* Controlador */}
        <g className={cx('about-loop__node', on(2))}>
          <rect x="375" y="130" width="80" height="90" rx="4" />
          <path d="M401 130 V220 M428 130 V220" />
        </g>
        <text className="about-loop__tag" x="290" y="96">
          {t('about.loop.bus')}
        </text>
        <text className="about-loop__tag" x="340" y="181">
          {t('about.loop.controller')}
        </text>
        <circle
          key={step}
          className="about-loop__signal"
          r="7"
          style={{ offsetPath: `path("${trails[step]}")` }}
        />
      </svg>

      <div className="about-loop__side">
        <ol className="about-loop__steps">
          {steps.map((key, index) => {
            const open = index === step;
            return (
              <li key={key} className={cx('about-loop__step', open && 'about-loop__step--open')}>
                <button
                  type="button"
                  className="about-loop__button"
                  aria-expanded={open}
                  aria-controls={`${id}-${key}`}
                  onClick={() => {
                    setPlaying(false);
                    setStep(index);
                  }}
                >
                  <span className="about-loop__number" aria-hidden="true">
                    {index + 1}
                  </span>
                  {t(`about.loop.${key}.title`)}
                </button>
                <div id={`${id}-${key}`} className="about-loop__panel">
                  <p className="about-loop__text">{t(`about.loop.${key}.text`)}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <Button
          size="sm"
          icon={playing ? Pause : Play}
          onClick={() => {
            if (!playing) setStep(0);
            setPlaying(!playing);
          }}
        >
          {t(playing ? 'about.loop.pause' : 'about.loop.play')}
        </Button>
      </div>
    </div>
  );
}
