import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlantCreateOptions } from '../net/api';
import { ApiRequestError } from '../net/api';
import type { PlantSummary, ScenarioSummary } from '../net/contracts.generated';
import { HomePage } from './home/HomePage';
import { navigate } from './navigation';
import { CreatePlantDialog, parseUnitId } from './scenarios/CreatePlantDialog';
import { ScenariosPage } from './scenarios/ScenariosPage';
import { GlobalBar } from './shell/GlobalBar';
import { SiteFooter } from './shell/SiteFooter';

const caldeira: ScenarioSummary = {
  id: 'caldeira',
  stepSeconds: 0.01,
  noiseSeed: 101,
  inputs: ['FV-101_command'],
  outputs: ['LT-101'],
  io: {
    coils: 1,
    discreteInputs: 6,
    holdingRegisters: 3,
    inputRegisters: 6,
    diagnosticRegisters: 10,
  },
  transmitters: ['LT-101', 'PT-101'],
  disturbances: [{ input: 'FV-103_command', min: 0, max: 1, unit: '%', unitFactor: 100 }],
  model: null,
};

const plant = { id: 'p-1', scenarioId: 'caldeira' } as PlantSummary;

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  window.history.replaceState(null, '', '/');
});

describe('barra global (T02)', () => {
  it('marca Cenários na página de cenários e leva à documentação do site (T26)', () => {
    render(<GlobalBar path="/scenarios" />);
    const nav = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(nav).getByRole('link', { name: 'Cenários' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const docsLink = within(nav).getByRole('link', { name: 'Documentação' });
    expect(docsLink).toHaveAttribute('href', '/docs');
    expect(docsLink).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: 'Instrumenta, página inicial' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('o menu de tema troca o tema e o nome do botão diz o escolhido', () => {
    render(<GlobalBar path="/" />);
    fireEvent.click(screen.getByRole('button', { name: 'Tema: automático' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Tema: escuro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('button', { name: 'Tema: escuro' })).toBeInTheDocument();
  });

  it('o link interno troca a página sem recarregar', () => {
    render(<GlobalBar path="/" />);
    fireEvent.click(screen.getByRole('link', { name: 'Cenários' }));
    expect(window.location.pathname).toBe('/scenarios');
  });

  it('a página nova abre no topo; com uma seção, quem rola é a página', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    navigate('/docs/modbus#portas');
    expect(scrollTo).not.toHaveBeenCalled();
    navigate('/about');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });
});

describe('rodapé', () => {
  it('mostra a versão vinda de /api/health (critério da Etapa 0)', async () => {
    render(
      <SiteFooter
        load={() => Promise.resolve({ version: '0.1.0+abc123', serverTimeUtc: '2026-11-11' })}
      />,
    );
    const status = await screen.findByTestId('health-version');
    expect(status).toHaveTextContent(/^Servidor no ar$/);
    expect(status).toHaveAttribute('title', 'Versão 0.1.0+abc123');
  });

  it('leva à documentação e ao código', () => {
    render(<SiteFooter load={() => new Promise(() => {})} />);
    expect(screen.getByRole('link', { name: 'Documentação' })).toHaveAttribute('href', '/docs');
    expect(screen.getByRole('link', { name: 'Código-fonte' })).toHaveAttribute(
      'href',
      'https://github.com/Saulojo/instrumenta',
    );
  });

  it('avisa quando o servidor não responde', async () => {
    render(<SiteFooter load={() => Promise.reject(new Error('offline'))} />);
    expect(await screen.findByText(/Servidor fora do ar/)).toBeInTheDocument();
  });
});

describe('cenários (T03) e criar planta (T04)', () => {
  it('o cartão mostra etiquetas e o resumo do mapa Modbus', async () => {
    render(<ScenariosPage load={() => Promise.resolve([caldeira])} />);
    const card = await screen.findByRole('article', { name: 'Caldeira com tubulão' });
    expect(within(card).getByText('Malhas LIC-101 e PIC-101')).toBeInTheDocument();
    expect(within(card).getByText('6 + 10')).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: /Esquema da caldeira/ })).toBeInTheDocument();
  });

  it('abrir planta cria com o formato e o Unit ID escolhidos e vai para a planta', async () => {
    const create = vi.fn<(id: string, options: PlantCreateOptions) => Promise<PlantSummary>>(() =>
      Promise.resolve(plant),
    );
    const onCreated = vi.fn();
    render(
      <ScenariosPage
        load={() => Promise.resolve([caldeira])}
        create={create}
        onCreated={onCreated}
      />,
    );
    fireEvent.click(await screen.findByTestId('open-caldeira'));
    const dialog = screen.getByRole('dialog', { name: 'Abrir planta' });
    expect(within(dialog).getByText('Caldeira com tubulão')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Formato analógico'), {
      target: { value: 'float32' },
    });
    fireEvent.change(within(dialog).getByLabelText('Unit ID'), { target: { value: '7' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('create-plant-submit'));
    });
    expect(create).toHaveBeenCalledWith('caldeira', { format: 'float32', unitId: 7 });
    expect(onCreated).toHaveBeenCalledWith(plant);
  });

  it('Unit ID fora da faixa mostra o erro e não cria', () => {
    const create = vi.fn();
    render(
      <CreatePlantDialog
        scenarioId="caldeira"
        open
        onClose={() => {}}
        onCreated={() => {}}
        create={create}
      />,
    );
    fireEvent.change(screen.getByLabelText('Unit ID'), { target: { value: '300' } });
    fireEvent.click(screen.getByTestId('create-plant-submit'));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Unit ID')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Use um número inteiro de 1 a 255.')).toBeInTheDocument();
  });

  it('servidor lotado (E07): mostra o que fazer e deixa tentar de novo', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new ApiRequestError('modbus-ports-exhausted', 503))
      .mockResolvedValueOnce(plant);
    const onCreated = vi.fn();
    render(
      <CreatePlantDialog
        scenarioId="caldeira"
        open
        onClose={() => {}}
        onCreated={onCreated}
        create={create}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-plant-submit'));
    });
    const dialog = screen.getByRole('dialog', { name: 'Não foi possível abrir a planta' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Não há porta Modbus livre');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));
    });
    expect(onCreated).toHaveBeenCalledWith(plant);
  });

  it('lê o Unit ID só como inteiro de 1 a 255', () => {
    expect(parseUnitId(' 17 ')).toBe(17);
    expect(parseUnitId('0')).toBeNull();
    expect(parseUnitId('256')).toBeNull();
    expect(parseUnitId('1.5')).toBeNull();
    expect(parseUnitId('')).toBeNull();
  });
});

describe('página inicial (T01)', () => {
  it('leva aos cenários e mostra como funciona, os cenários e os mestres', async () => {
    render(<HomePage load={() => Promise.resolve([caldeira])} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Uma planta industrial no navegador',
    );
    expect(screen.getByRole('link', { name: 'Experimentar sem conta' })).toHaveAttribute(
      'href',
      '/scenarios',
    );
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(3);
    expect(
      await screen.findByRole('article', { name: 'Caldeira com tubulão' }),
    ).toBeInTheDocument();
    expect(screen.getByText('TIA Portal · MB_CLIENT')).toBeInTheDocument();
  });
});
