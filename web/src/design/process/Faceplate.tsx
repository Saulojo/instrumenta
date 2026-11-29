import { X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button';
import { cx } from '../components/cx';
import { Input } from '../components/Field';
import { Mark, SectionLabel } from '../components/Panel';
import { RangeBar, type RangeBarProps, type ValueState } from './Values';

export interface FaceplateFact {
  label: ReactNode;
  value: ReactNode;
}

export interface FaceplateForce {
  /** Se o valor está forçado agora. */
  forced: boolean;
  /** Valor inicial do campo (o valor atual, já formatado). */
  initialText: string;
  unit?: string | undefined;
  /** Nome acessível do campo (ex.: "Valor a forçar de LT-101"). */
  inputLabel: string;
  disabled?: boolean | undefined;
  /** Forçar o texto digitado (quem chama converte no idioma). */
  onForce: (text: string) => void;
  onRelease: () => void;
}

export interface FaceplateProps {
  /** Tipo do instrumento (ex.: "Transmissor de nível · HART"). */
  kind: ReactNode;
  /** Tag e nome (ex.: "LT-101 · Nível do tubulão"). */
  title: ReactNode;
  value: string;
  unit?: string | undefined;
  state?: ValueState | undefined;
  /** Barra de faixa grande, com os limites embaixo. */
  bar?: Omit<RangeBarProps, 'size'> | undefined;
  /** Corrente, % da faixa, valor no Modbus, faixa, amortecimento… */
  facts?: readonly FaceplateFact[] | undefined;
  /** Destaque de falha (E10), acima dos dados. */
  fault?: ReactNode | undefined;
  force?: FaceplateForce | undefined;
  /** Links para monitor, configurador HART, gráfico. */
  links?: ReactNode | undefined;
  onClose: () => void;
  className?: string | undefined;
  'data-testid'?: string | undefined;
}

/**
 * Detalhe de instrumento (T07, nível 3 da ISA-101): valor grande em mono, barra de faixa, dados do
 * instrumento e forçar ou liberar. Painel lateral sobre o Processo.
 */
export function Faceplate({
  kind,
  title,
  value,
  unit,
  state = 'normal',
  bar,
  facts,
  fault,
  force,
  links,
  onClose,
  className,
  ...rest
}: FaceplateProps) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <aside
      className={cx('ui-faceplate', className)}
      aria-labelledby={titleId}
      data-testid={rest['data-testid']}
    >
      <div className="ui-faceplate__header">
        <div className="ui-faceplate__heading">
          <SectionLabel>{kind}</SectionLabel>
          <h2 id={titleId} className="ui-faceplate__title" tabIndex={-1}>
            {title}
          </h2>
        </div>
        <Button variant="ghost" size="sm" icon={X} iconOnly onClick={onClose}>
          {t('faceplate.close')}
        </Button>
      </div>

      <p
        className={cx(
          'ui-faceplate__reading',
          state !== 'normal' && `ui-faceplate__reading--${state}`,
        )}
      >
        <span className="ui-faceplate__value" data-testid="faceplate-value">
          {value}
        </span>
        {unit && <span className="ui-faceplate__unit">{unit}</span>}
        <span className="ui-faceplate__state">
          {state === 'forced' && <Mark kind="forced">{t('monitor.forced')}</Mark>}
          {state === 'fault' && <Mark kind="fault">{t('hmi.faultMark')}</Mark>}
          {state === 'normal' && t('faceplate.normal')}
        </span>
      </p>

      {bar && <RangeBar {...bar} size="lg" />}
      {fault}

      {facts && facts.length > 0 && (
        <dl className="ui-faceplate__facts">
          {facts.map((fact, index) => (
            <div key={index} className="ui-faceplate__fact">
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {force && <ForceSection force={force} />}
      {links && <div className="ui-faceplate__links">{links}</div>}
    </aside>
  );
}

function ForceSection({ force }: { force: FaceplateForce }) {
  const { t } = useTranslation();
  const [text, setText] = useState(force.initialText);
  const headingId = useId();
  const hintId = useId();
  return (
    <section className="ui-faceplate__force" aria-labelledby={headingId}>
      <h3 id={headingId} className="ui-faceplate__force-title">
        {t('faceplate.forceHeading')}
      </h3>
      <p id={hintId} className="ui-field__hint">
        {t('faceplate.forceHint')}
      </p>
      <div className="ui-faceplate__force-row">
        <Input
          mono
          className="ui-faceplate__force-input"
          inputMode="decimal"
          aria-label={force.inputLabel}
          aria-describedby={hintId}
          value={text}
          disabled={force.disabled}
          onChange={(event) => setText(event.target.value)}
          data-testid="faceplate-force-value"
        />
        {force.unit && <span>{force.unit}</span>}
        <Button
          size="sm"
          disabled={force.disabled}
          onClick={() => force.onForce(text)}
          data-testid="faceplate-force"
        >
          {t('monitor.force')}
        </Button>
        {force.forced && (
          <Button
            size="sm"
            disabled={force.disabled}
            onClick={force.onRelease}
            data-testid="faceplate-release"
          >
            {t('monitor.release')}
          </Button>
        )}
      </div>
    </section>
  );
}
