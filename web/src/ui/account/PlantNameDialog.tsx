import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input } from '../../design/components';
import { apiErrorText } from '../format';
import { useAction } from './useAction';

export interface PlantNameDialogProps {
  title: string;
  text?: string | undefined;
  initialName: string;
  confirmLabel: string;
  /** Guarda o nome; se lançar, o erro aparece no diálogo. */
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

/** Pede o nome de uma planta salva (renomear, duplicar). */
export function PlantNameDialog({
  title,
  text,
  initialName,
  confirmLabel,
  onSubmit,
  onClose,
}: PlantNameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const action = useAction();
  const formId = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      data-testid="plant-name-dialog"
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
          void action.run(() => onSubmit(name.trim())).then((ok) => ok && onClose());
        }}
      >
        {text && <p>{text}</p>}
        <Field
          label={t('createPlant.name')}
          error={action.error ? apiErrorText(t, action.error) : undefined}
        >
          <Input
            required
            maxLength={80}
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
