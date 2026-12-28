import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '../../design/components';
import { redeemCode } from '../../net/sharing';
import { useAction } from '../account/useAction';
import { apiErrorText } from '../format';
import { navigate, plantPath } from '../navigation';

/** Entrar numa planta com um código de convite (D81); dá certo e leva à planta. */
export function CodeForm({
  initialCode = '',
  wide = false,
}: {
  initialCode?: string;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState(initialCode);
  const action = useAction();
  return (
    <form
      className={wide ? 'auth__form' : 'code-form'}
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(async () => {
          const joined = await redeemCode(code);
          navigate(plantPath(joined.plantId));
        });
      }}
    >
      <Field
        label={wide ? t('join.codeLabel') : t('myPlants.haveCode')}
        error={action.error ? apiErrorText(t, action.error) : undefined}
      >
        <Input
          mono
          required
          maxLength={16}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={t('myPlants.codePlaceholder')}
          value={code}
          data-testid="join-code"
          onChange={(event) => setCode(event.target.value.toUpperCase())}
        />
      </Field>
      <Button
        type="submit"
        variant={wide ? 'primary' : 'secondary'}
        className={wide ? 'auth__wide' : undefined}
        disabled={action.busy}
        data-testid="join-submit"
      >
        {wide ? t('join.submit') : t('myPlants.enterCode')}
      </Button>
    </form>
  );
}
