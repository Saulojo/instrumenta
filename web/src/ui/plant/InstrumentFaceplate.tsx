import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Faceplate } from '../../design/process';
import type {
  ForcedInputInfo,
  InstrumentFaultInfo,
  StateMessage,
  WelcomeMessage,
} from '../../net/contracts.generated';
import { ModbusAreas } from '../../net/contracts.generated';
import { faultDetail } from '../faults';
import { formatNumber, formatPercent, fractionOfRange, signalLabel } from '../format';
import { readSignal, transmitterKind } from './signals';

/** Número digitado no idioma (vírgula ou ponto decimal); nulo se não for número. */
export function parseDecimal(text: string): number | null {
  const clean = text.trim().replace(/\s/g, '').replace(',', '.');
  if (clean === '' || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : null;
}

export interface InstrumentFaceplateProps {
  welcome: WelcomeMessage;
  state: StateMessage;
  signal: string;
  forced: readonly ForcedInputInfo[];
  /** Falha do transmissor, se esta pessoa pode saber dela. */
  fault?: InstrumentFaultInfo | undefined;
  disabled: boolean;
  onForce: (value: number) => void;
  onRelease: () => void;
  onShowInMonitor: () => void;
  onShowInChart: () => void;
  onClose: () => void;
}

/**
 * Detalhe de um transmissor (T07), num painel lateral sobre o Processo: valor, faixa, endereço no Modbus e
 * forçar ou liberar. Corrente em mA e amortecimento vêm com o HART (Etapas 17 e 18); o valor bruto que o
 * mestre lê está no monitor.
 */
export function InstrumentFaceplate({
  welcome,
  state,
  signal,
  forced,
  fault,
  disabled,
  onForce,
  onRelease,
  onShowInMonitor,
  onShowInChart,
  onClose,
}: InstrumentFaceplateProps) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const reading = readSignal(welcome, state, signal, i18n.language);
  const force = forced.find((f) => f.signal === signal && f.area === ModbusAreas.inputRegister);

  useEffect(() => {
    // O foco vai para o painel ao abrir (ou ao trocar de instrumento), para o leitor de tela anunciar o título.
    ref.current?.querySelector<HTMLElement>('h2')?.focus();
  }, [signal]);

  if (!reading) return null;
  const { info } = reading;
  const kind = transmitterKind(signal);
  const factor = info.unitFactor;
  const lrv = info.lrv === null ? null : info.lrv * factor;
  const urv = info.urv === null ? null : info.urv * factor;
  // Forçado: tudo o que o painel mostra é o que o mestre lê; a medição da planta vai num dado à parte.
  const shown = force ? force.value : reading.engineering;
  const fraction = fractionOfRange(shown / factor, info);
  const number = (value: number) => formatNumber(i18n.language, value);
  const withUnit = (value: number) => (info.unit ? `${number(value)} ${info.unit}` : number(value));

  const facts = [
    ...(fault ? [{ label: t('faults.label'), value: faultDetail(t, i18n.language, fault) }] : []),
    ...(force ? [{ label: t('faceplate.plantValue'), value: withUnit(reading.engineering) }] : []),
    ...(fraction === null
      ? []
      : [
          {
            label: t('faceplate.percentOfRange'),
            value: formatPercent(i18n.language, fraction * 100),
          },
        ]),
    ...(lrv === null || urv === null
      ? []
      : [{ label: t('faceplate.range'), value: `${number(lrv)} – ${withUnit(urv)}` }]),
    ...(info.modbus
      ? [
          {
            label: t('faceplate.modbusAddress'),
            value: t('faceplate.modbusAddressValue', {
              area: t(`ioMap.areas.${info.modbus.area as 'input-register'}`),
              address: info.modbus.address,
              classic: info.modbus.classicAddress,
            }),
          },
        ]
      : []),
  ];

  return (
    <div
      ref={ref}
      className="plant-faceplate"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <Faceplate
        key={signal}
        kind={kind ? t(`faceplate.transmitter.${kind}`) : signal}
        title={signalLabel(t, welcome.plant.scenarioId, signal)}
        value={number(shown)}
        unit={info.unit}
        state={force ? 'forced' : fault ? 'fault' : 'normal'}
        bar={
          lrv === null || urv === null
            ? undefined
            : {
                value: shown,
                min: lrv,
                max: urv,
                label: signal,
                valueText: withUnit(shown),
                scale: [withUnit(lrv), withUnit(urv)],
              }
        }
        facts={facts}
        force={
          info.modbus
            ? {
                forced: force !== undefined,
                initialText: force ? number(force.value) : reading.text,
                unit: info.unit,
                inputLabel: t('faceplate.forceInputLabel', { tag: signal, unit: info.unit }),
                disabled,
                onForce: (text) => {
                  const value = parseDecimal(text);
                  if (value !== null) onForce(value);
                },
                onRelease,
              }
            : undefined
        }
        links={
          <>
            <button type="button" className="plant-faceplate__link" onClick={onShowInMonitor}>
              {t('faceplate.viewInMonitor')}
            </button>
            <button type="button" className="plant-faceplate__link" onClick={onShowInChart}>
              {t('faceplate.openChart')}
            </button>
          </>
        }
        onClose={onClose}
        data-testid="faceplate"
      />
    </div>
  );
}
