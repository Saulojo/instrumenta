import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, Mark, Table } from '../../design/components';
import { LogEventKinds, type LogEntryInfo } from '../../net/contracts.generated';
import { describeLogEntry, logArgument } from '../logText';

/** Argumentos do evento mostrados em colunas próprias. */
const AUTHOR = 'author';
const SETTING = 'setting';

export const logFilters = [
  'all',
  'connections',
  'pairing',
  'exceptions',
  'settings',
  'plant',
] as const;
export type LogFilter = (typeof logFilters)[number];

/** Grupo de cada tipo de evento, para os filtros. */
export function logGroup(kind: string): Exclude<LogFilter, 'all'> {
  switch (kind) {
    case LogEventKinds.connectionAuthorized:
    case LogEventKinds.connectionRefused:
    case LogEventKinds.connectionClosed:
    case LogEventKinds.connectionLimit:
      return 'connections';
    case LogEventKinds.pairingRequested:
    case LogEventKinds.pairingAccepted:
    case LogEventKinds.pairingRefused:
    case LogEventKinds.pairingExpired:
    case LogEventKinds.masterAuthorized:
    case LogEventKinds.masterRevoked:
    case LogEventKinds.masterReplaced:
      return 'pairing';
    case LogEventKinds.modbusException:
      return 'exceptions';
    case LogEventKinds.settingChanged:
      return 'settings';
    default:
      return 'plant';
  }
}

export interface LogTabProps {
  scenarioId: string;
  log: readonly LogEntryInfo[];
  /** Eventos guardados no máximo (o servidor guarda os mesmos). */
  limit: number;
}

/**
 * Log de comunicação (T10, RF05): conexões, pareamentos, exceções Modbus, mudanças de configuração e eventos
 * da planta, do mais novo para o mais antigo, com filtro por tipo. Exceções levam a marca EXCEÇÃO (texto e
 * borda, sem cor de alarme). Eventos repetidos aparecem uma vez, com a contagem.
 */
export function LogTab({ scenarioId, log, limit }: LogTabProps) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<LogFilter>('all');
  const time = new Intl.DateTimeFormat(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const exceptions = log.filter((e) => e.kind === LogEventKinds.modbusException).length;
  const entries = [...log]
    .reverse()
    .filter((entry) => filter === 'all' || logGroup(entry.kind) === filter);

  return (
    <div className="log-tab" data-testid="log">
      <div className="log-tab__toolbar">
        <div className="log-tab__filters" role="group" aria-label={t('log.filtersLabel')}>
          {logFilters.map((f) => (
            <button
              key={f}
              type="button"
              className="log-tab__filter"
              aria-pressed={filter === f}
              data-testid={`log-filter-${f}`}
              onClick={() => setFilter(f)}
            >
              <Chip selected={filter === f}>
                {f === 'exceptions'
                  ? t('log.filters.exceptions', { count: exceptions })
                  : t(`log.filters.${f}`)}
              </Chip>
            </button>
          ))}
        </div>
        <span className="log-tab__window">{t('log.window', { count: limit })}</span>
      </div>

      {entries.length === 0 ? (
        <p className="log-tab__empty">{t('log.empty')}</p>
      ) : (
        <Table caption={t('log.heading')} captionHidden>
          <thead>
            <tr>
              <th scope="col">{t('log.columns.time')}</th>
              <th scope="col">{t('log.columns.event')}</th>
              <th scope="col">{t('log.columns.author')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr
                key={entry.id}
                data-testid="log-entry"
                data-kind={entry.kind}
                data-setting={logArgument(entry, SETTING)}
              >
                <td className="ui-table__mono">{time.format(new Date(entry.timeUtc))}</td>
                <td>
                  {entry.kind === LogEventKinds.modbusException && (
                    <>
                      <Mark kind="exception">{t('log.exceptionMark')}</Mark>{' '}
                    </>
                  )}
                  {describeLogEntry(t, i18n.language, scenarioId, entry)}
                  {entry.count > 1 && (
                    <>
                      {' '}
                      <Chip className="log-tab__count">
                        {t('log.count', { count: entry.count })}
                      </Chip>
                    </>
                  )}
                </td>
                <td className="ui-table__mono">{logArgument(entry, AUTHOR)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
