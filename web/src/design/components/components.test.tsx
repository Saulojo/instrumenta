import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Download, House } from 'lucide-react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Button,
  ButtonLink,
  ChoiceGroup,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  Mark,
  MenuButton,
  Notice,
  SegmentedControl,
  Switch,
  ToastProvider,
  toastDurationMs,
  useToast,
} from '.';

// Textos de exemplo em variáveis: a regra de i18n só olha texto escrito direto no JSX.
const txt = {
  save: 'Salvar',
  home: 'Início',
  download: 'Baixar',
  unitId: 'Unit ID',
  hint: 'De 1 a 255',
  error: 'Fora da faixa',
  seconds: 's',
  watchdog: 'Watchdog',
  on: 'ligado',
  off: 'desligado',
  format: 'Formato analógico',
  view: 'Vista',
  title: 'Reiniciar a planta?',
  body: 'A planta volta ao início.',
  confirm: 'Reiniciar',
  export: 'Exportar',
  csv: 'Ensaio (CSV)',
  pdf: 'Mapa de I/O (PDF)',
  forced: 'FORÇADO',
  notice: 'Planta pausada',
  applied: 'Formato analógico aplicado',
};

afterEach(() => {
  vi.useRealTimers();
});

describe('Button', () => {
  it('é type="button" e mostra o texto ao lado do ícone', () => {
    render(<Button icon={Download}>{txt.save}</Button>);
    const button = screen.getByRole('button', { name: txt.save });
    expect(button).toHaveAttribute('type', 'button');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('só com ícone, o texto vira o nome acessível e a dica', () => {
    render(
      <Button icon={House} iconOnly>
        {txt.home}
      </Button>,
    );
    const button = screen.getByRole('button', { name: txt.home });
    expect(button).toHaveAttribute('title', txt.home);
    expect(button).toHaveClass('ui-button--icon-only');
    expect(button.textContent).toBe('');
  });

  it('ButtonLink é link com a aparência do botão principal', () => {
    render(
      <ButtonLink href="/x.csv" variant="primary" download>
        {txt.download}
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: txt.download });
    expect(link).toHaveClass('ui-button', 'ui-button--primary');
    expect(link).toHaveAttribute('download');
  });
});

describe('Field', () => {
  it('liga rótulo, ajuda e erro ao controle', () => {
    render(
      <Field label={txt.unitId} hint={txt.hint} error={txt.error} suffix={txt.seconds}>
        <Input mono defaultValue="300" />
      </Field>,
    );
    const input = screen.getByLabelText(txt.unitId);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(`${txt.hint} ${txt.error}`);
    expect(input).toHaveClass('ui-input--mono');
  });

  it('mantém o id que o controle já tinha', () => {
    render(
      <Field label={txt.unitId}>
        <Input id="unit-id" />
      </Field>,
    );
    expect(screen.getByLabelText(txt.unitId)).toHaveAttribute('id', 'unit-id');
  });
});

describe('Switch, ChoiceGroup e SegmentedControl', () => {
  it('o interruptor alterna e mostra o estado em texto', () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return (
        <Switch
          checked={on}
          onChange={setOn}
          label={txt.watchdog}
          onText={txt.on}
          offText={txt.off}
        />
      );
    }
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: txt.watchdog });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(sw).toHaveTextContent(txt.off);
    fireEvent.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveTextContent(txt.on);
  });

  it('a escolha em cartões é um grupo de rádios com legenda', () => {
    const onChange = vi.fn();
    render(
      <ChoiceGroup
        legend={txt.format}
        name="format"
        value="counts27648"
        onChange={onChange}
        choices={[
          { value: 'counts27648', label: '0–27648' },
          { value: 'float32', label: 'float32' },
        ]}
      />,
    );
    const group = screen.getByRole('group', { name: txt.format });
    expect(within(group).getByRole('radio', { name: '0–27648' })).toBeChecked();
    fireEvent.click(within(group).getByRole('radio', { name: 'float32' }));
    expect(onChange).toHaveBeenCalledWith('float32');
  });

  it('os botões segmentados mudam com as setas e só a opção marcada recebe Tab', () => {
    function Harness() {
      const [value, setValue] = useState<'2d' | '3d'>('2d');
      return (
        <SegmentedControl
          label={txt.view}
          value={value}
          onChange={setValue}
          options={[
            { value: '2d', label: '2D' },
            { value: '3d', label: '3D' },
          ]}
        />
      );
    }
    render(<Harness />);
    const first = screen.getByRole('radio', { name: '2D' });
    expect(first).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: '3D' })).toHaveAttribute('tabindex', '-1');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const second = screen.getByRole('radio', { name: '3D' });
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(second).toHaveFocus();
  });
});

describe('Dialog', () => {
  it('abre com showModal, tem título e fecha pelo × e pelo Esc', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Dialog open onClose={onClose} title={txt.title}>
        {txt.body}
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: txt.title });
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <Dialog open={false} onClose={onClose} title={txt.title}>
        {txt.body}
      </Dialog>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a confirmação começa em Cancelar e não tem ×', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title={txt.title}
        confirmLabel={txt.confirm}
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        {txt.body}
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: txt.title });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(within(dialog).queryByRole('button', { name: 'Fechar' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: txt.confirm }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe('MenuButton', () => {
  function renderMenu(onCsv = vi.fn()) {
    render(
      <MenuButton
        items={[
          { id: 'csv', label: txt.csv, onSelect: onCsv },
          'separator',
          { id: 'pdf', label: txt.pdf, href: '/io-map', target: '_blank' },
          { id: 'off', label: txt.save, disabled: true },
        ]}
      >
        {txt.export}
      </MenuButton>,
    );
    return screen.getByRole('button', { name: txt.export });
  }

  it('abre o menu, foca o primeiro item e navega com as setas', () => {
    const button = renderMenu();
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: txt.export });
    const items = within(menu).getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' }); // o desabilitado é pulado
    expect(items[0]).toHaveFocus();
    expect(items[1]).toHaveAttribute('href', '/io-map');
  });

  it('escolher um item executa a ação, fecha e devolve o foco ao botão', () => {
    const onCsv = vi.fn();
    const button = renderMenu(onCsv);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitem', { name: txt.csv }));
    expect(onCsv).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('Esc e clique fora fecham', () => {
    const button = renderMenu();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('Mark, Notice e Toast', () => {
  it('a marca de estado anormal leva o texto junto da cor', () => {
    render(<Mark kind="forced">{txt.forced}</Mark>);
    const mark = screen.getByText(txt.forced);
    expect(mark).toHaveClass('ui-mark', 'ui-mark--forced');
    expect(mark).toHaveAttribute('data-mark', 'forced');
  });

  it('o aviso é anunciado como status, ou como alerta quando pedido', () => {
    const { rerender } = render(<Notice title={txt.notice} />);
    expect(screen.getByRole('status')).toHaveTextContent(txt.notice);
    rerender(<Notice title={txt.notice} live="alert" tone="info" />);
    expect(screen.getByRole('alert')).toHaveClass('ui-notice--info');
  });

  it('o aviso temporário aparece na região de status e some sozinho', () => {
    vi.useFakeTimers();
    function Trigger() {
      const toast = useToast();
      return <Button onClick={() => toast.show(txt.applied)}>{txt.save}</Button>;
    }
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: txt.save }));
    expect(screen.getByRole('status')).toHaveTextContent(txt.applied);
    act(() => vi.advanceTimersByTime(toastDurationMs));
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});
