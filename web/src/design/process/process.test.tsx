import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  AlarmBand,
  AlarmPriorityIcon,
  DrumSymbol,
  Faceplate,
  PumpSymbol,
  RangeBar,
  SymbolFigure,
  TagValue,
  toAlarmPriority,
  Trend,
  trendPolyline,
} from '.';

// Textos de exemplo em variáveis: a regra de i18n só olha texto escrito direto no JSX.
const txt = {
  lt: 'LT-101',
  level: 'nível',
  value: '0,512',
  unit: 'm',
  watchdog: 'Watchdog disparado',
  lshh: 'LSHH-101 · Nível muito alto',
  psv: 'PSV-101 aberta',
  since: 'desde t = 12,0 s',
  kind: 'Transmissor de nível · HART',
  title: 'LT-101 · Nível do tubulão',
  inputLabel: 'Valor a forçar de LT-101',
  current: 'Corrente',
  ma: '10,83 mA',
  trend: 'Tendência das medições',
  pump: 'Bomba P-101',
};

describe('prioridade de alarme (D50)', () => {
  it('cada prioridade tem forma, número e nome próprios', () => {
    const { container } = render(
      <>
        <AlarmPriorityIcon priority={1} />
        <AlarmPriorityIcon priority={2} />
        <AlarmPriorityIcon priority={3} />
      </>,
    );
    const [one, two, three] = screen.getAllByRole('img');
    expect(one).toHaveAccessibleName('Prioridade 1');
    expect(one?.querySelector('circle')).not.toBeNull();
    expect(two?.querySelector('path')).not.toBeNull();
    expect(three?.querySelector('rect')).not.toBeNull();
    expect(three).toHaveTextContent('3');
    expect(container.querySelectorAll('.ui-priority--2')).toHaveLength(1);
  });

  it('com rótulo vazio é decorativo', () => {
    const { container } = render(<AlarmPriorityIcon priority={2} label="" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('prioridade desconhecida vira 1 (nunca esconder um alarme)', () => {
    expect(toAlarmPriority(2)).toBe(2);
    expect(toAlarmPriority(3)).toBe(3);
    expect(toAlarmPriority(7)).toBe(1);
    expect(toAlarmPriority(0)).toBe(1);
  });
});

describe('AlarmBand', () => {
  it('sem alarme, mostra a linha neutra', () => {
    render(<AlarmBand alarms={[]} />);
    expect(screen.getByTestId('alarms-none')).toHaveTextContent('Nenhum alarme ativo');
  });

  it('ordena pela prioridade e escreve ALARME em cada linha', () => {
    render(
      <AlarmBand
        alarms={[
          { id: 'PSV-101_open', priority: 3, title: txt.psv, since: txt.since },
          { id: 'LSHH-101', priority: 2, title: txt.lshh, since: txt.since },
          { id: 'watchdog', priority: 1, title: txt.watchdog, since: txt.since },
        ]}
      />,
    );
    const rows = within(screen.getByRole('region', { name: 'Alarmes' })).getAllByRole('listitem');
    expect(rows.map((row) => row.getAttribute('data-alarm'))).toEqual([
      'watchdog',
      'LSHH-101',
      'PSV-101_open',
    ]);
    const [, second] = rows;
    if (!second) {
      throw new Error('faltou a segunda linha de alarme');
    }
    expect(second).toHaveTextContent('ALARME');
    expect(within(second).getByRole('img')).toHaveAccessibleName('Prioridade 2');
  });
});

describe('RangeBar e TagValue', () => {
  it('a barra é um medidor com o valor por extenso e o ponteiro limitado à faixa', () => {
    render(
      <RangeBar
        value={1.5}
        min={0}
        max={1.2}
        normalLow={0.3}
        normalHigh={0.9}
        label={txt.lt}
        valueText="1,500 m"
      />,
    );
    const meter = screen.getByRole('meter', { name: txt.lt });
    expect(meter).toHaveAttribute('aria-valuetext', '1,500 m');
    expect(meter).toHaveAttribute('aria-valuenow', '1.2');
    expect(screen.getByTestId('range-pointer').style.getPropertyValue('--pos')).toBe('100%');
    const band = meter.querySelector<HTMLElement>('.ui-range__band');
    expect(band?.style.getPropertyValue('--band-start')).toBe('25%');
    expect(band?.style.getPropertyValue('--band-width')).toBe('50%');
  });

  it('a etiqueta forçada escreve FORÇADO e abre o detalhe', () => {
    const onOpen = vi.fn();
    render(
      <TagValue
        tag={txt.lt}
        name={txt.level}
        value={txt.value}
        unit={txt.unit}
        state="forced"
        onOpen={onOpen}
        data-testid="tag-lt"
      />,
    );
    const tag = screen.getByTestId('tag-lt');
    expect(tag.tagName).toBe('BUTTON');
    expect(tag).toHaveAttribute('data-state', 'forced');
    expect(tag).toHaveTextContent('FORÇADO');
    fireEvent.click(tag);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('em falha escreve FALHA; com alarme, mostra a prioridade antes da tag', () => {
    const { rerender } = render(
      <TagValue tag={txt.lt} value={txt.value} state="fault" data-testid="t" />,
    );
    expect(screen.getByTestId('t')).toHaveTextContent('FALHA');
    rerender(<TagValue tag={txt.lt} value={txt.value} alarmPriority={2} data-testid="t" />);
    expect(screen.getByTestId('t')).toHaveClass('ui-tag--alarm-2');
    expect(screen.getByRole('img', { name: 'Prioridade 2' })).toBeInTheDocument();
  });
});

describe('símbolos ISA-5.1', () => {
  it('a bomba em operação fica preenchida, sem cor própria', () => {
    const { container } = render(
      <SymbolFigure width={72} height={56} label={txt.pump}>
        <PumpSymbol running />
      </SymbolFigure>,
    );
    expect(screen.getByRole('img', { name: txt.pump })).toBeInTheDocument();
    expect(container.querySelector('g')).toHaveClass('ui-sym--on');
  });

  it('o tubulão limita o nível entre vazio e cheio e desenha a água até o nível', () => {
    const { container, rerender } = render(
      <svg>
        <DrumSymbol width={200} height={80} level={0.25} />
      </svg>,
    );
    expect(container.querySelector('.ui-sym__water')).toHaveAttribute('y', '60');
    rerender(
      <svg>
        <DrumSymbol width={200} height={80} level={1.7} />
      </svg>,
    );
    expect(container.querySelector('[data-level]')).toHaveAttribute('data-level', '1');
  });
});

describe('Trend', () => {
  it('converte tempo e % da faixa em coordenadas, só dentro da janela', () => {
    expect(
      trendPolyline(
        [
          [0, 50],
          [10, 0],
          [20, 100],
          [30, 150],
        ],
        10,
        20,
        100,
      ),
    ).toBe('0.0,100.0 500.0,0.0 1000.0,0.0');
  });

  it('desenha uma linha por série com data-signal e a legenda com o valor atual', () => {
    const { container } = render(
      <Trend
        label={txt.trend}
        windowSeconds={120}
        series={[
          { id: 'LT-101', label: 'LT-101', valueText: '0,512 m', points: [[1, 40]] },
          { id: 'PT-101', label: 'PT-101', points: [[1, 60]] },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: txt.trend })).toBeInTheDocument();
    expect(container.querySelector('polyline[data-signal="PT-101"]')).toHaveClass(
      'ui-trend__line--2',
    );
    expect(screen.getByText('0,512 m')).toBeInTheDocument();
  });
});

describe('Faceplate', () => {
  function renderFaceplate(forced: boolean, onForce = vi.fn(), onRelease = vi.fn()) {
    const onClose = vi.fn();
    render(
      <Faceplate
        kind={txt.kind}
        title={txt.title}
        value={txt.value}
        unit={txt.unit}
        state={forced ? 'forced' : 'normal'}
        facts={[{ label: txt.current, value: txt.ma }]}
        force={{
          forced,
          initialText: txt.value,
          unit: txt.unit,
          inputLabel: txt.inputLabel,
          onForce,
          onRelease,
        }}
        onClose={onClose}
      />,
    );
    return onClose;
  }

  it('mostra título, valor grande, estado normal e os dados do instrumento', () => {
    const onClose = renderFaceplate(false);
    const aside = screen.getByRole('complementary', { name: txt.title });
    expect(within(aside).getByTestId('faceplate-value')).toHaveTextContent(txt.value);
    expect(aside).toHaveTextContent('Normal');
    expect(within(aside).getByRole('term')).toHaveTextContent(txt.current);
    expect(screen.queryByTestId('faceplate-release')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar detalhe' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('força o valor digitado e, forçado, oferece Liberar', () => {
    const onForce = vi.fn();
    const onRelease = vi.fn();
    renderFaceplate(true, onForce, onRelease);
    const input = screen.getByLabelText(txt.inputLabel);
    fireEvent.change(input, { target: { value: '0,3' } });
    fireEvent.click(screen.getByTestId('faceplate-force'));
    expect(onForce).toHaveBeenCalledWith('0,3');
    expect(screen.getByText('FORÇADO')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('faceplate-release'));
    expect(onRelease).toHaveBeenCalledOnce();
  });
});
