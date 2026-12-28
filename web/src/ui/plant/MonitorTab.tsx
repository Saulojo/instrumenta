import { MoreVertical } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  Dialog,
  Field,
  Input,
  Mark,
  Menu,
  SegmentedControl,
  Select,
  Table,
  type MenuEntry,
} from '../../design/components';
import { cx } from '../../design/components/cx';
import { useDismiss } from '../../design/components/useDismiss';
import {
  ModbusAreas,
  MonitorPointKinds,
  type MonitorLayoutMessage,
  type MonitorMessage,
  type MonitorPointInfo,
  type MonitorWriteInfo,
  type WriteConflictInfo,
} from '../../net/contracts.generated';
import { formatNumber, signalLabel, translateDynamic } from '../format';
import { parseDecimal } from './InstrumentFaceplate';
import {
  isForceable,
  loadNotation,
  NOTATIONS,
  rawText,
  saveNotation,
  type AddressNotation,
} from './monitorData';
import { useNow } from './useNow';

/** Escrita do mestre destacada por este tempo (ms). */
export const recentWriteMs = 3000;

/** Atualizações do monitor por segundo (D44: 10 Hz, pelo relógio do servidor). */
const monitorRate = 10;

export interface MonitorTabProps {
  scenarioId: string;
  layout: MonitorLayoutMessage | null;
  monitor: MonitorMessage | null;
  writes: readonly MonitorWriteInfo[];
  /** Pontos que mais de um mestre está escrevendo (D84). */
  conflicts?: readonly WriteConflictInfo[] | undefined;
  paused: boolean;
  disabled: boolean;
  /** Liga o monitor ao montar e desliga ao desmontar. */
  onSubscribe: (enabled: boolean) => void;
  onForce: (area: string, signal: string, value: number) => void;
  onRelease: (area: string, signal: string) => void;
  /** Abre o detalhe do instrumento (T07), nas linhas dos transmissores. */
  onOpenInstrument?: ((signal: string) => void) | undefined;
  /** Abre a aba Gráficos com o sinal da linha. */
  onShowInChart?: ((signal: string) => void) | undefined;
  /** Sinais com detalhe de instrumento. */
  instruments?: readonly string[] | undefined;
}

const AREAS = [
  ModbusAreas.coil,
  ModbusAreas.discreteInput,
  ModbusAreas.holdingRegister,
  ModbusAreas.inputRegister,
];

interface ForceTarget {
  point: MonitorPointInfo;
  current: number;
}

/**
 * Monitor de registradores (T09, RF05): cada ponto do mapa ao vivo, com valor bruto, valor de engenharia e a
 * última escrita (IP do mestre e horário), em base 0 ou na notação clássica, com busca e destaque das escritas
 * recentes. Forçar e liberar ficam no menu de ações da linha.
 */
export function MonitorTab(props: MonitorTabProps) {
  const {
    scenarioId,
    layout,
    monitor,
    writes,
    conflicts = [],
    paused,
    disabled,
    onSubscribe,
  } = props;
  const { t, i18n } = useTranslation();
  const [notation, setNotation] = useState<AddressNotation>(loadNotation);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(true);
  const [forcing, setForcing] = useState<ForceTarget | null>(null);
  const now = useNow(500);
  const searchId = useId();

  useEffect(() => {
    onSubscribe(true);
    return () => onSubscribe(false);
  }, [onSubscribe]);

  const chooseNotation = (value: AddressNotation) => {
    setNotation(value);
    saveNotation(value);
  };

  const time = new Intl.DateTimeFormat(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  // Posição de cada linha nos valores brutos (cada linha ocupa `length` palavras).
  const offsets: number[] = [];
  let offset = 0;
  for (const point of layout?.points ?? []) {
    offsets.push(offset);
    offset += point.length;
  }

  const wanted = query.trim().toLowerCase();
  const matches = (point: MonitorPointInfo) =>
    wanted === '' ||
    point.signal.toLowerCase().includes(wanted) ||
    signalLabel(t, scenarioId, point.signal).toLowerCase().includes(wanted);

  function rowActions(point: MonitorPointInfo, value: number, forced: boolean): MenuEntry[] {
    const actions: MenuEntry[] = [];
    if (isForceable(point)) {
      actions.push({
        id: 'force',
        label: t('monitor.forceValueMenu'),
        disabled,
        onSelect: () => setForcing({ point, current: value }),
        testId: `force-menu-${point.signal}`,
      });
      if (forced) {
        actions.push({
          id: 'release',
          label: t('monitor.release'),
          disabled,
          onSelect: () => props.onRelease(point.area, point.signal),
          testId: `release-${point.signal}`,
        });
      }
    }
    const open = props.onOpenInstrument;
    if (open && props.instruments?.includes(point.signal)) {
      actions.push({
        id: 'detail',
        label: t('monitor.openDetail'),
        onSelect: () => open(point.signal),
      });
    }
    const chart = props.onShowInChart;
    if (chart && point.kind !== MonitorPointKinds.heartbeat && point.signal !== 'watchdog') {
      actions.push({
        id: 'chart',
        label: t('monitor.viewInChart'),
        onSelect: () => chart(point.signal),
      });
    }
    return actions;
  }

  return (
    <div className="monitor-tab" data-testid="monitor">
      <div className="monitor-tab__toolbar">
        <span className="monitor-tab__label">{t('monitor.notationShort')}</span>
        <SegmentedControl
          label={t('monitor.notation')}
          value={notation}
          options={NOTATIONS.map((value) => ({
            value,
            label: t(`monitor.${value}`),
            testId: `notation-${value}`,
          }))}
          onChange={chooseNotation}
        />
        <label htmlFor={searchId} className="ui-visually-hidden">
          {t('monitor.searchLabel')}
        </label>
        <Input
          id={searchId}
          type="search"
          className="monitor-tab__search"
          placeholder={t('monitor.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="monitor-search"
        />
        <Checkbox
          label={t('monitor.highlightRecent')}
          checked={highlight}
          onChange={(e) => setHighlight(e.target.checked)}
        />
        {paused && (
          <Mark kind="paused" data-testid="monitor-paused" role="status">
            {t('monitor.paused')}
          </Mark>
        )}
        <span className="monitor-tab__rate">{t('monitor.rate', { count: monitorRate })}</span>
      </div>

      {!layout || !monitor ? (
        <p className="monitor-tab__waiting">{t('monitor.waiting')}</p>
      ) : (
        <Table caption={t('monitor.heading')} captionHidden data-step={monitor.step}>
          <thead>
            <tr>
              <th scope="col">{t('monitor.columns.address')}</th>
              <th scope="col">{t('monitor.columns.signal')}</th>
              <th scope="col" className="ui-table__num">
                {t('monitor.columns.raw')}
              </th>
              <th scope="col" className="ui-table__num">
                {t('monitor.columns.value')}
              </th>
              <th scope="col">{t('monitor.columns.lastWrite')}</th>
              <th scope="col">
                <span className="ui-visually-hidden">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          {AREAS.map((area) => {
            const rows = layout.points
              .map((point, index) => ({ point, index }))
              .filter((r) => r.point.area === area && matches(r.point));
            if (rows.length === 0) return null;
            const writable = area === ModbusAreas.coil || area === ModbusAreas.holdingRegister;
            return (
              <tbody key={area}>
                <tr className="ui-table__group">
                  <th scope="rowgroup" colSpan={6}>
                    {translateDynamic(t, `monitor.areas.${area}`, area)} ·{' '}
                    {t(`monitor.direction.${writable ? 'write' : 'read'}`)}
                  </th>
                </tr>
                {rows.map(({ point, index }) => {
                  const start = offsets[index] ?? 0;
                  const words = monitor.raw.slice(start, start + point.length);
                  const value = monitor.values[index] ?? 0;
                  const forced = monitor.forced.includes(index);
                  const write = writes.find((w) => w.point === index);
                  const conflict = conflicts.find(
                    (c) => c.area === point.area && c.signal === point.signal,
                  );
                  const recent =
                    highlight &&
                    write !== undefined &&
                    now - Date.parse(write.timeUtc) < recentWriteMs;
                  const address = notation === 'classic' ? point.classicAddress : point.address;
                  const digital =
                    point.kind === MonitorPointKinds.digital ||
                    point.kind === MonitorPointKinds.watchdogStatus;
                  const label = signalLabel(t, scenarioId, point.signal);
                  const actions = rowActions(point, value, forced);
                  return (
                    <tr
                      key={`${point.area}-${point.address}`}
                      className={cx(
                        forced && 'ui-table__row--forced',
                        recent && 'ui-table__row--recent',
                      )}
                      data-testid={`monitor-${point.area}-${point.signal}-${point.kind}`}
                      data-raw={words.join(',')}
                      data-value={value}
                      data-forced={forced}
                      data-author={write?.author ?? ''}
                      data-recent={recent}
                      data-conflict={conflict !== undefined}
                    >
                      <td className="ui-table__mono">
                        {address}
                        {point.length === 2 && `–${address + 1}`}
                      </td>
                      <td>
                        {label}
                        {forced && (
                          <>
                            {' '}
                            <Mark kind="forced">{t('monitor.forced')}</Mark>
                          </>
                        )}
                      </td>
                      <td className="ui-table__num">{rawText(point, words)}</td>
                      <td className="ui-table__num">
                        {digital || point.kind === MonitorPointKinds.heartbeat
                          ? String(value)
                          : formatNumber(i18n.language, value)}
                        {point.unit && !digital && ` ${point.unit}`}
                      </td>
                      <td className="monitor-tab__write">
                        {conflict && (
                          <>
                            <Mark kind="exception" title={conflict.writers.join(', ')}>
                              {t('conflicts.mark')}
                            </Mark>{' '}
                          </>
                        )}
                        {write &&
                          t('monitor.writtenBy', {
                            author: write.author,
                            time: time.format(new Date(write.timeUtc)),
                          })}
                      </td>
                      <td className="ui-table__num">
                        {actions.length > 0 && (
                          <RowMenu
                            label={t('monitor.rowActionsFor', { signal: label })}
                            items={actions}
                            testId={`row-actions-${point.signal}`}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </Table>
      )}

      {forcing && (
        <ForceDialog
          target={forcing}
          scenarioId={scenarioId}
          onClose={() => setForcing(null)}
          onForce={(v) => {
            props.onForce(forcing.point.area, forcing.point.signal, v);
            setForcing(null);
          }}
        />
      )}
    </div>
  );
}

/** Botão ⋮ com o menu de ações de uma linha. */
function RowMenu({
  label,
  items,
  testId,
}: {
  label: string;
  items: readonly MenuEntry[];
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(anchor, open, () => setOpen(false));
  return (
    <span ref={anchor} className="ui-popover-anchor">
      <Button
        ref={button}
        variant="ghost"
        size="sm"
        icon={MoreVertical}
        iconOnly
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </Button>
      {open && (
        <div id={menuId} className="ui-popover ui-popover--end">
          <Menu
            label={label}
            items={items}
            onClose={(reason) => {
              setOpen(false);
              if (reason === 'escape') button.current?.focus();
            }}
          />
        </div>
      )}
    </span>
  );
}

/** Forçar uma entrada: valor de engenharia (analógica) ou 0/1 (discreta). */
function ForceDialog({
  target,
  scenarioId,
  onClose,
  onForce,
}: {
  target: ForceTarget;
  scenarioId: string;
  onClose: () => void;
  onForce: (value: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const { point, current } = target;
  const digital = point.area === ModbusAreas.discreteInput;
  const [text, setText] = useState(
    digital ? (current >= 0.5 ? '0' : '1') : formatNumber(i18n.language, current),
  );
  const parsed = digital ? Number(text) : parseDecimal(text);
  const label = signalLabel(t, scenarioId, point.signal);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('monitor.forceTitle', { signal: label })}
      data-testid="force-dialog"
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={parsed === null}
            data-testid={`force-${point.signal}`}
            onClick={() => {
              if (parsed !== null) onForce(parsed);
            }}
          >
            {t('monitor.force')}
          </Button>
        </>
      }
    >
      <p className="ui-field__hint">{t('faceplate.forceHint')}</p>
      <Field
        label={t('monitor.forceValue', { signal: point.signal })}
        suffix={digital ? undefined : point.unit}
      >
        {digital ? (
          <Select
            value={text}
            data-autofocus
            data-testid={`force-value-${point.signal}`}
            onChange={(e) => setText(e.target.value)}
          >
            <option value="0">{t('monitor.off')}</option>
            <option value="1">{t('monitor.on')}</option>
          </Select>
        ) : (
          <Input
            mono
            inputMode="decimal"
            value={text}
            data-autofocus
            data-testid={`force-value-${point.signal}`}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
    </Dialog>
  );
}
