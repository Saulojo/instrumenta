import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ButtonLink, Notice } from '../design/components';
import { ApiRequestError, fetchIoMap, ioMapCsvUrl } from '../net/api';
import type { IoMapResponse, IoMapRow } from '../net/contracts.generated';
import { apiErrorText, signalLabel, translateDynamic } from './format';
import { navigate, plantPath } from './navigation';
import { Logo } from './shell/Logo';

export interface IoMapPrintPageProps {
  plantId: string;
}

/** Endereço de uma linha: um registrador, ou o primeiro e o último (float32 ocupa 2). */
function addressText(start: number, length: number): string {
  return length > 1 ? `${start}–${start + length - 1}` : String(start);
}

/**
 * Mapa de I/O da planta (T11) numa página própria para imprimir ou salvar em PDF pelo navegador (D45): a mesma
 * lista do CSV, com os nomes traduzidos e um cabeçalho com a identidade visual. A folha é sempre clara, como o
 * papel; os controles não saem na impressão.
 */
export function IoMapPrintPage({ plantId }: IoMapPrintPageProps) {
  const { t, i18n } = useTranslation();
  const [map, setMap] = useState<IoMapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generated] = useState(() => new Date());

  useEffect(() => {
    const abort = new AbortController();
    fetchIoMap(plantId, abort.signal)
      .then(setMap)
      .catch((e: unknown) => {
        if (abort.signal.aborted) return;
        setError(e instanceof ApiRequestError ? e.code : 'network');
      });
    return () => abort.abort();
  }, [plantId]);

  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 });
  const range = (row: IoMapRow) =>
    row.lrv === null || row.urv === null
      ? ''
      : `${number.format(row.lrv)} – ${number.format(row.urv)}`;
  const raw = (row: IoMapRow) => (row.rawMin === null ? '' : `${row.rawMin} – ${row.rawMax}`);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });

  return (
    <div className="io-map-page">
      <div className="io-map-page__toolbar no-print">
        <Button icon={ArrowLeft} onClick={() => navigate(plantPath(plantId))}>
          {t('ioMap.back')}
        </Button>
        <span className="io-map-page__spacer" />
        <Button
          variant="primary"
          icon={Printer}
          disabled={!map}
          data-testid="io-map-print"
          onClick={() => window.print()}
        >
          {t('ioMap.print')}
        </Button>
        <ButtonLink icon={Download} href={ioMapCsvUrl(plantId)} download>
          {t('ioMap.downloadCsv')}
        </ButtonLink>
      </div>

      {error && (
        <Notice live="alert" className="no-print">
          {apiErrorText(t, error)}
        </Notice>
      )}
      {!map && !error && <p className="io-map-page__loading">{t('ioMap.loading')}</p>}

      {map && (
        <article className="io-map-sheet" data-theme="light" aria-labelledby="io-map-title">
          <header className="io-map-sheet__header">
            <Logo />
            <div>
              <h1 id="io-map-title" className="io-map-sheet__title">
                {t('ioMap.heading', {
                  scenario: translateDynamic(
                    t,
                    `scenarios.names.${map.scenarioId}`,
                    map.scenarioId,
                  ),
                })}
              </h1>
              <p className="io-map-sheet__facts" data-testid="io-map-facts">
                {t('ioMap.facts', {
                  format: translateDynamic(t, `settings.values.format.${map.format}`, map.format),
                  wordOrder: translateDynamic(
                    t,
                    `settings.values.wordOrder.${map.wordOrder}`,
                    map.wordOrder,
                  ),
                  unitId: map.unitId,
                  port: map.port,
                })}{' '}
                · {t('ioMap.generatedAt', { date: date.format(generated) })}
              </p>
            </div>
          </header>
          <table className="io-map" data-testid="io-map-table">
            <thead>
              <tr>
                <th scope="col">{t('ioMap.columns.area')}</th>
                <th scope="col">{t('ioMap.columns.address')}</th>
                <th scope="col">{t('ioMap.columns.classic')}</th>
                <th scope="col">{t('ioMap.columns.signal')}</th>
                <th scope="col">{t('ioMap.columns.master')}</th>
                <th scope="col">{t('ioMap.columns.dataType')}</th>
                <th scope="col">{t('ioMap.columns.raw')}</th>
                <th scope="col">{t('ioMap.columns.range')}</th>
                <th scope="col">{t('ioMap.columns.unit')}</th>
              </tr>
            </thead>
            <tbody>
              {map.rows.map((row) => (
                <tr
                  key={`${row.area}-${row.address}`}
                  data-testid="io-map-row"
                  data-area={row.area}
                  data-address={row.address}
                  data-signal={row.signal}
                >
                  <td>{translateDynamic(t, `ioMap.areas.${row.area}`, row.area)}</td>
                  <td className="io-map__mono">{addressText(row.address, row.length)}</td>
                  <td className="io-map__mono">{addressText(row.classicAddress, row.length)}</td>
                  <td>{signalLabel(t, map.scenarioId, row.signal)}</td>
                  <td>{translateDynamic(t, `ioMap.access.${row.access}`, row.access)}</td>
                  <td className="io-map__mono">{row.dataType}</td>
                  <td className="io-map__mono">{raw(row)}</td>
                  <td className="io-map__mono">{range(row)}</td>
                  <td>{row.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="io-map-sheet__note">
            {translateDynamic(t, `ioMap.rangeNotes.${map.format}`, '')}
          </p>
        </article>
      )}
    </div>
  );
}
