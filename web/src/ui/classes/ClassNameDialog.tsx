import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input } from '../../design/components';
import type { ClassRequest } from '../../net/contracts.generated';
import { useAction } from '../account/useAction';
import { apiErrorText } from '../format';

export interface ClassNameDialogProps {
  title: string;
  confirmLabel: string;
  initial?: { name: string; term: string };
  /** Explicação abaixo dos campos. */
  hint?: string | undefined;
  /** Guarda; se lançar, o erro aparece no diálogo. */
  onSubmit: (values: ClassRequest) => Promise<void>;
  onClose: () => void;
}

/** Nome e período de uma turma (criar, editar). */
export function ClassNameDialog({
  title,
  confirmLabel,
  initial = { name: '', term: '' },
  hint,
  onSubmit,
  onClose,
}: ClassNameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial.name);
  const [term, setTerm] = useState(initial.term);
  const action = useAction();
  const formId = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      data-testid="class-dialog"
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" disabled={action.busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="auth__form"
        onSubmit={(event) => {
          event.preventDefault();
          void action
            .run(() => onSubmit({ name: name.trim(), term: term.trim() }))
            .then((ok) => ok && onClose());
        }}
      >
        <Field
          label={t('classes.name')}
          error={action.error ? apiErrorText(t, action.error) : undefined}
        >
          <Input
            required
            maxLength={80}
            data-autofocus
            placeholder={t('classes.namePlaceholder')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={t('classes.term')} hint={t('classes.termHint')}>
          <Input maxLength={20} value={term} onChange={(event) => setTerm(event.target.value)} />
        </Field>
        {hint && <p>{hint}</p>}
      </form>
    </Dialog>
  );
}
