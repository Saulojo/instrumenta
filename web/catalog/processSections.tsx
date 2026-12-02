import { useState } from 'react';
import {
  AlarmBand,
  AlarmPriorityIcon,
  ControlValveSymbol,
  DrumSymbol,
  Faceplate,
  InstrumentBalloonSymbol,
  PumpSymbol,
  RangeBar,
  SymbolFigure,
  TagValue,
  Trend,
  ValueText,
  type TrendPoint,
} from '../src/design/process';
import type { SectionSpec } from './types';

/*
 * Seções de processo do catálogo (Etapa D2, parte C). Valores fictícios e fixos, para as capturas serem
 * estáveis; as séries da tendência são funções do tempo, sem sorteio.
 */

function series(f: (t: number) => number): TrendPoint[] {
  return Array.from({ length: 121 }, (_, i) => [i, f(i)] as const);
}

const trendSeries = [
  {
    id: 'LT-101',
    label: 'LT-101',
    valueText: '0,512 m',
    points: series((t) => 42 + 6 * Math.sin(t / 12)),
  },
  {
    id: 'PT-101',
    label: 'PT-101',
    valueText: '10,03 bar',
    points: series((t) => 66 + 4 * Math.cos(t / 18)),
  },
  {
    id: 'FT-101',
    label: 'FT-101',
    valueText: '2,41 kg/s',
    points: series((t) => 48 + 10 * Math.sin(t / 9 + 1)),
  },
  {
    id: 'FT-102',
    label: 'FT-102',
    valueText: '2,38 kg/s',
    points: series((t) => (t < 60 ? 47 : 58) + 2 * Math.sin(t / 7)),
  },
  {
    id: 'FV-101',
    label: 'FV-101 pos',
    valueText: '61,2 %',
    points: series((t) => 61 + 8 * Math.sin(t / 15 + 2)),
  },
];

export const processSections: SectionSpec[] = [
  {
    id: 'alarms',
    title: 'Alarmes',
    description:
      'D50: prioridade por cor, forma e número (círculo 1, triângulo 2, quadrado 3). A faixa ordena pela prioridade; sem piscar.',
    render: () => (
      <div className="catalog__stack">
        <div className="catalog__row">
          <AlarmPriorityIcon priority={1} />
          <AlarmPriorityIcon priority={2} />
          <AlarmPriorityIcon priority={3} />
          <AlarmPriorityIcon priority={2} size={14} />
        </div>
        <AlarmBand alarms={[]} className="catalog__fill" />
        <AlarmBand
          className="catalog__fill"
          alarms={[
            {
              id: 'LSHH-101',
              priority: 2,
              title: 'LSHH-101 · Nível muito alto',
              detail: 'LT-101 está forçado',
              since: 'desde t = 1 276,9 s',
            },
            {
              id: 'watchdog',
              priority: 1,
              title: 'Watchdog disparado (estado seguro)',
              detail: 'FV-101 aberta, FV-102 fechada',
              since: 'desde t = 1 280,2 s',
            },
            {
              id: 'PSV-101_open',
              priority: 3,
              title: 'PSV-101 · Válvula de alívio aberta',
              since: 'desde t = 1 281,0 s',
            },
          ]}
        />
      </div>
    ),
  },
  {
    id: 'values',
    title: 'Valores e barras de faixa',
    description:
      'Números em mono com casas fixas e a unidade depois. Barra só nas variáveis controladas (LT-101, PT-101). FORÇADO e FALHA escritos.',
    render: () => (
      <div className="catalog__stack">
        <div className="catalog__row catalog__row--top">
          <TagValue
            tag="LT-101"
            name="nível"
            value="0,512"
            unit="m"
            bar={{ value: 0.512, min: 0, max: 1.2, normalLow: 0.3, normalHigh: 0.9 }}
            onOpen={() => {}}
          />
          <TagValue
            tag="PT-101"
            name="pressão"
            value="10,03"
            unit="bar"
            bar={{ value: 10.03, min: 0, max: 16, normalHigh: 12 }}
          />
          <TagValue tag="LT-101" name="nível" value="0,300" unit="m" state="forced" />
          <TagValue tag="PT-101" name="pressão" value="21,0" unit="mA" state="fault" />
          <TagValue tag="LSHH-101" value="ativa" alarmPriority={2} />
          <TagValue tag="FV-101" value="61,2" unit="%" />
        </div>
        <ValueText value="2,41" unit="kg/s" />
        <RangeBar
          className="catalog__fill"
          size="lg"
          value={0.512}
          min={0}
          max={1.2}
          normalLow={0.3}
          normalHigh={0.9}
          label="LT-101 · nível"
          valueText="0,512 m"
          scale={['0 m', 'LSLL 0,30', 'LSHH 0,90', '1,2 m']}
        />
      </div>
    ),
  },
  {
    id: 'symbols',
    title: 'Símbolos de processo (ISA-5.1)',
    description:
      'Traço em cinza; em operação, preenchido em cinza-escuro (sem verde). O acento azul nunca entra no desenho do processo.',
    render: () => (
      <div className="catalog__row catalog__row--top">
        <figure className="catalog__figure">
          <SymbolFigure width={72} height={56} label="Bomba parada">
            <PumpSymbol />
          </SymbolFigure>
          <figcaption>Bomba parada</figcaption>
        </figure>
        <figure className="catalog__figure">
          <SymbolFigure width={72} height={56} label="Bomba em operação">
            <PumpSymbol running />
          </SymbolFigure>
          <figcaption>Em operação</figcaption>
        </figure>
        <figure className="catalog__figure">
          <SymbolFigure width={56} height={48} label="Válvula de controle">
            <ControlValveSymbol />
          </SymbolFigure>
          <figcaption>Válvula de controle</figcaption>
        </figure>
        <figure className="catalog__figure">
          <SymbolFigure width={56} height={56} label="Transmissor LT-101">
            <InstrumentBalloonSymbol letters="LT" loop="101" />
          </SymbolFigure>
          <figcaption>Instrumento no campo</figcaption>
        </figure>
        <figure className="catalog__figure">
          <SymbolFigure width={56} height={56} label="Chave LSHH-101 no painel">
            <InstrumentBalloonSymbol letters="LSHH" loop="101" panel />
          </SymbolFigure>
          <figcaption>No painel</figcaption>
        </figure>
        <figure className="catalog__figure">
          <SymbolFigure width={160} height={64} label="Tubulão com nível em 45 %">
            <DrumSymbol x={2} y={2} width={156} height={60} level={0.45} />
          </SymbolFigure>
          <figcaption>Tubulão (água e nível)</figcaption>
        </figure>
      </div>
    ),
  },
  {
    id: 'trend',
    title: 'Tendência',
    description:
      'Em % da faixa de cada instrumento. Cada série com cor e traço próprios (contínuo, tracejado, pontilhado, traço-ponto), repetidos na legenda.',
    render: () => (
      <Trend
        label="Tendência de LT-101, PT-101, FT-101, FT-102 e FV-101 nos últimos 2 minutos"
        windowSeconds={120}
        series={trendSeries}
      />
    ),
  },
  {
    id: 'faceplate',
    title: 'Detalhe de instrumento (T07)',
    description:
      'Nível 3 da ISA-101: valor grande, barra de faixa com os limites, dados do instrumento e forçar ou liberar.',
    render: () => <FaceplateSpecimen />,
  },
];

function FaceplateSpecimen() {
  const [forced, setForced] = useState(true);
  return (
    <Faceplate
      className="catalog__faceplate"
      kind="Transmissor de nível · HART"
      title="LT-101 · Nível do tubulão"
      value={forced ? '0,300' : '0,512'}
      unit="m"
      state={forced ? 'forced' : 'normal'}
      bar={{
        value: forced ? 0.3 : 0.512,
        min: 0,
        max: 1.2,
        normalLow: 0.3,
        normalHigh: 0.9,
        label: 'LT-101 · nível',
        valueText: forced ? '0,300 m' : '0,512 m',
        scale: ['0 m', 'LSLL 0,30', 'LSHH 0,90', '1,2 m'],
      }}
      facts={[
        { label: '% da faixa', value: forced ? '25,0 %' : '42,7 %' },
        { label: 'Corrente', value: forced ? '8,00 mA' : '10,83 mA' },
        { label: 'Valor no Modbus', value: forced ? '6912 (30001)' : '11 796 (30001)' },
        { label: 'Faixa (LRV–URV)', value: '0 – 1,2 m' },
        { label: 'Amortecimento', value: '0,5 s' },
      ]}
      force={{
        forced,
        initialText: '0,300',
        unit: 'm',
        inputLabel: 'Valor a forçar de LT-101 (m)',
        onForce: () => setForced(true),
        onRelease: () => setForced(false),
      }}
      links={
        <>
          <a href="#faceplate">Ver no monitor</a>
          <a href="#faceplate">Configurador HART</a>
          <a href="#faceplate">Gráfico</a>
        </>
      }
      onClose={() => {}}
    />
  );
}
