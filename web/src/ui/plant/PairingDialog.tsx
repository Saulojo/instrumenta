import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Button, Dialog, Notice } from '../../design/components';
import type { PairingRequestResponse } from '../../net/contracts.generated';

export interface PairingDialogProps {
  request: PairingRequestResponse;
  /** Porta Modbus da planta, onde o pedido chegou. */
  port: number;
  /** Mestres que aceitar o pedido vai desconectar (modo um mestre por vez, D42). */
  replaces?: readonly string[] | undefined;
  onAccept(): void;
  onRefuse(): void;
  /** Fechar sem responder (Esc ou ×): o aviso fica na barra de estado até o prazo (E02). */
  onDismiss(): void;
}

/** Relógio que anda de segundo em segundo (para o prazo do pedido). */
function useNow(periodMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), periodMs);
    return () => clearInterval(timer);
  }, [periodMs]);
  return now;
}

/**
 * Pedido de conexão Modbus (T05b, D38): de onde vem, quando chegou e em quanto tempo fecha sozinho. Aceite só
 * se for o seu mestre.
 */
export function PairingDialog({
  request,
  port,
  replaces = [],
  onAccept,
  onRefuse,
  onDismiss,
}: PairingDialogProps) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const arrived = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'medium' }).format(
    new Date(request.requestedUtc),
  );
  const seconds = Math.max(0, Math.ceil((Date.parse(request.expiresUtc) - now) / 1000));

  return (
    <Dialog
      open
      onClose={onDismiss}
      title={t('pairing.title')}
      data-testid="pairing-dialog"
      footer={
        <>
          <Button onClick={onRefuse}>{t('pairing.refuse')}</Button>
          <Button variant="primary" data-autofocus onClick={onAccept}>
            {t('pairing.accept')}
          </Button>
        </>
      }
    >
      <div className="pairing">
        <p className="pairing__question">
          <Trans
            i18nKey="pairing.question"
            values={{ address: request.address }}
            components={{ strong: <strong className="ui-value" /> }}
          />
        </p>
        <dl className="pairing__facts">
          <dt>{t('pairing.portLabel')}</dt>
          <dd className="ui-value">{port}</dd>
          <dt>{t('pairing.arrivedAt')}</dt>
          <dd className="ui-value">{arrived}</dd>
          <dt>{t('pairing.closesIn')}</dt>
          <dd className="ui-value" data-testid="pairing-seconds">
            {t('plant.seconds', { value: seconds })}
          </dd>
        </dl>
        {replaces.length > 0 && (
          <Notice live="none" data-testid="pairing-replaces">
            {t('pairing.replaceWarning', { address: replaces.join(', ') })}
          </Notice>
        )}
        <p className="ui-field__hint">{t('pairing.hint')}</p>
      </div>
    </Dialog>
  );
}
