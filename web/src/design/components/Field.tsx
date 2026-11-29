import {
  cloneElement,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
} from 'react';
import { cx } from './cx';

interface ControlA11yProps {
  id?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
}

export interface FieldProps {
  label: ReactNode;
  /** Texto de ajuda abaixo do controle (ligado por aria-describedby). */
  hint?: ReactNode | undefined;
  /** Erro de validação: vira texto em negrito e marca o controle como inválido (nunca só pela cor). */
  error?: ReactNode | undefined;
  /** Unidade ou texto depois do controle (ex.: "s", "%"). */
  suffix?: ReactNode | undefined;
  /** O controle: Input ou Select. O Field liga rótulo, ajuda e erro a ele. */
  children: ReactElement<ControlA11yProps>;
  className?: string | undefined;
}

/** Rótulo, controle, unidade, ajuda e erro, ligados por id. */
export function Field({ label, hint, error, suffix, children, className }: FieldProps) {
  const generated = useId();
  const controlId = (isValidElement(children) && children.props.id) || `${generated}-control`;
  const hintId = hint ? `${generated}-hint` : undefined;
  const errorId = error ? `${generated}-error` : undefined;
  const describedBy =
    [children.props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = cloneElement(children, {
    id: controlId,
    'aria-describedby': describedBy,
    'aria-invalid': error ? true : children.props['aria-invalid'],
  });

  return (
    <div className={cx('ui-field', className)}>
      <label className="ui-field__label" htmlFor={controlId}>
        {label}
      </label>
      <div className="ui-field__control">
        {control}
        {suffix && <span className="ui-field__suffix">{suffix}</span>}
      </div>
      {hint && (
        <p className="ui-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="ui-field__error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Valores, endereços e tags: fonte mono com dígitos de mesma largura. */
  mono?: boolean | undefined;
  ref?: Ref<HTMLInputElement> | undefined;
};

export function Input({ mono = false, className, ...rest }: InputProps) {
  return <input className={cx('ui-input', mono && 'ui-input--mono', className)} {...rest} />;
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  ref?: Ref<HTMLSelectElement>;
};

export function Select({ className, ...rest }: SelectProps) {
  return <select className={cx('ui-select', className)} {...rest} />;
}

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: ReactNode;
  ref?: Ref<HTMLInputElement> | undefined;
};

/** Caixa de seleção com o rótulo clicável. */
export function Checkbox({ label, className, disabled, ...rest }: CheckboxProps) {
  return (
    <label className={cx('ui-check', disabled && 'ui-check--disabled', className)}>
      <input type="checkbox" className="ui-check__input" disabled={disabled} {...rest} />
      <span>{label}</span>
    </label>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Rótulo visível; também é o nome acessível. */
  label: ReactNode;
  /** Textos do estado, mostrados ao lado (o estado nunca fica só na cor do trilho). */
  onText: ReactNode;
  offText: ReactNode;
  disabled?: boolean | undefined;
  id?: string | undefined;
  'data-testid'?: string | undefined;
}

/** Interruptor liga e desliga (role="switch"), para opções que valem na hora. */
export function Switch({
  checked,
  onChange,
  label,
  onText,
  offText,
  disabled,
  id,
  ...rest
}: SwitchProps) {
  const generated = useId();
  const labelId = `${generated}-label`;
  return (
    <button
      type="button"
      role="switch"
      id={id}
      className="ui-switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      data-testid={rest['data-testid']}
    >
      <span id={labelId}>{label}</span>
      <span className="ui-switch__track" aria-hidden="true">
        <span className="ui-switch__thumb" />
      </span>
      <span aria-hidden="true">{checked ? onText : offText}</span>
    </button>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  description?: ReactNode | undefined;
  disabled?: boolean | undefined;
  testId?: string | undefined;
}

export interface ChoiceGroupProps<T extends string> {
  legend: ReactNode;
  /** Legenda só para leitores de tela (quando um título visível já diz o mesmo). */
  legendHidden?: boolean | undefined;
  name: string;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
  disabled?: boolean | undefined;
  className?: string | undefined;
  'data-testid'?: string | undefined;
}

/** Escolha única em cartões (rádios num fieldset), com descrição de cada opção. */
export function ChoiceGroup<T extends string>({
  legend,
  legendHidden = false,
  name,
  value,
  choices,
  onChange,
  disabled,
  className,
  ...rest
}: ChoiceGroupProps<T>) {
  return (
    <fieldset
      className={cx('ui-choices', className)}
      disabled={disabled}
      data-testid={rest['data-testid']}
    >
      <legend className={legendHidden ? 'ui-visually-hidden' : 'ui-choices__legend'}>
        {legend}
      </legend>
      {choices.map((choice) => {
        const checked = choice.value === value;
        const off = disabled || choice.disabled;
        return (
          <label
            key={choice.value}
            className={cx(
              'ui-choice',
              checked && 'ui-choice--checked',
              off && 'ui-choice--disabled',
            )}
          >
            <input
              type="radio"
              className="ui-choice__input"
              name={name}
              value={choice.value}
              checked={checked}
              disabled={choice.disabled}
              onChange={() => onChange(choice.value)}
              data-testid={choice.testId}
            />
            <span>
              <span className="ui-choice__label">{choice.label}</span>
              {choice.description && (
                <span className="ui-choice__description">{choice.description}</span>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  testId?: string | undefined;
}

export interface SegmentedControlProps<T extends string> {
  /** Nome acessível do grupo. */
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string | undefined;
}

/**
 * Botões segmentados de escolha única (ex.: 2D | 3D; janela do gráfico): um radiogroup com setas para mudar a
 * opção, como manda o padrão de rádio da WAI-ARIA.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  function move(from: number, delta: number, buttons: HTMLElement[]) {
    const next = (from + delta + options.length) % options.length;
    const option = options[next];
    if (option) {
      onChange(option.value);
      buttons[next]?.focus();
    }
  }

  return (
    <div className={cx('ui-segmented', className)} role="radiogroup" aria-label={label}>
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className="ui-segmented__option"
            data-testid={option.testId}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const buttons = [
                ...(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
                  '[role="radio"]',
                ) ?? []),
              ];
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault();
                move(index, 1, buttons);
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault();
                move(index, -1, buttons);
              }
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
