import { useTranslation } from 'react-i18next';
import { Mark, Table } from '../../design/components';
import type {
  ForcedInputInfo,
  SignalInfo,
  StateMessage,
  WelcomeMessage,
} from '../../net/contracts.generated';
import { formatSignal, signalLabel } from '../format';

export interface SignalTableProps {
  welcome: WelcomeMessage;
  state: StateMessage;
  /** Entradas forçadas, destacadas na tabela. */
  forced?: readonly ForcedInputInfo[];
}

/** Valor de um sinal para leitura: digital como ligado/desligado, analógico com unidade. */
export function useSignalText() {
  const { t, i18n } = useTranslation();
  return (si: number, signal: SignalInfo): string =>
    signal.kind === 'digital'
      ? si >= 0.5
        ? t('values.on')
        : t('values.off')
      : formatSignal(i18n.language, si, signal);
}

/** Tabela das saídas da planta; é o sinóptico dos cenários que ainda não têm um desenho próprio. */
export function SignalTable({ welcome, state, forced = [] }: SignalTableProps) {
  const { t } = useTranslation();
  const text = useSignalText();

  return (
    <Table caption={t('plant.values')} captionHidden>
      <tbody>
        {welcome.outputs.map((signal, i) => {
          const isForced = forced.some((f) => f.signal === signal.name);
          return (
            <tr key={signal.name} className={isForced ? 'ui-table__row--forced' : undefined}>
              <th scope="row">{signalLabel(t, welcome.plant.scenarioId, signal.name)}</th>
              <td
                className="ui-table__num"
                data-signal={signal.name}
                data-value={state.outputs[i]}
                data-forced={isForced}
              >
                {text(state.outputs[i] ?? 0, signal)}
                {isForced && (
                  <>
                    {' '}
                    <Mark kind="forced">{t('monitor.forced')}</Mark>
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
