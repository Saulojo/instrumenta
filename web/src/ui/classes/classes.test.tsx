import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PlantSocketProtocol,
  type ActivityInfo,
  type ActivityLiveMessage,
  type ClassDetails,
  type ClassStudentInfo,
  type LiveGroup,
  type PlantSummary,
} from '../../net/contracts.generated';
import { failure, fakeApi, memberSession, noContent, visitorSession } from '../../net/fakeApi';
import { FakeSocket } from '../../net/fakeSocket';
import { setSession } from '../../net/session';
import { welcome } from '../../net/testData';
import { classRouteFromPath } from '../navigation';
import { toLocalInput } from './ActivityDialog';
import { ActivityLivePage, matches, severity } from './ActivityLivePage';
import { ClassesPage } from './ClassesPage';
import { ClassPage } from './ClassPage';
import { formTeams, moveStudent } from './StudentsSection';

const student = (id: string, teamId: string | null = null, you = false): ClassStudentInfo => ({
  accountId: id,
  name: id.toUpperCase(),
  teamId,
  joinedUtc: '2026-12-01T12:00:00Z',
  you,
});
const activity: ActivityInfo = {
  id: 'a-1',
  name: 'Malha de nível',
  scenarioId: 'caldeira',
  perTeam: false,
  format: 'counts27648',
  watchdogEnabled: false,
  diagnosticsEnabled: true,
  initialFault: null,
  opensUtc: null,
  closesUtc: null,
  status: 'open',
  groups: 2,
  plants: 0,
  live: { running: 0, withMaster: 0, withAlarm: 0 },
  plantId: null,
};
const school: ClassDetails = {
  id: 'c-1',
  name: 'Turma A',
  term: '2026/2',
  teaching: true,
  teacherName: 'Rita',
  code: '4K9T-TQ2H',
  students: [student('ana'), student('bia'), student('caio')],
  teams: [],
  activities: [activity],
  maxStudents: 60,
};
const scenarios = [
  {
    id: 'caldeira',
    stepSeconds: 0.01,
    noiseSeed: 101,
    inputs: ['FV-103_command'],
    outputs: ['LT-101'],
    io: null,
    transmitters: ['LT-101', 'PT-101'],
    disturbances: [{ input: 'FV-103_command', min: 0, max: 1, unit: '%', unitFactor: 100 }],
  },
];

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
    await Promise.resolve();
  });
};

beforeEach(() => {
  FakeSocket.reset();
  window.localStorage.clear();
  act(() => setSession(memberSession));
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setSession(null));
});

describe('equipes (D88)', () => {
  const name = (n: number) => `Equipe ${n}`;

  it('forma equipes com quem está sem, e a última pode ficar menor', () => {
    expect(formTeams(school, 2, name)).toEqual([
      { id: null, name: 'Equipe 1', members: ['ana', 'bia'] },
      { id: null, name: 'Equipe 2', members: ['caio'] },
    ]);
  });

  it('não mexe nas equipes que existem nem repete o nome delas', () => {
    const some: ClassDetails = {
      ...school,
      students: [student('ana', 't-1'), student('bia'), student('caio')],
      teams: [{ id: 't-1', name: 'Equipe 1', hasPlants: false }],
    };
    expect(formTeams(some, 5, name)).toEqual([
      { id: 't-1', name: 'Equipe 1', members: ['ana'] },
      { id: null, name: 'Equipe 2', members: ['bia', 'caio'] },
    ]);
  });

  it('trocar o último aluno desfaz a equipe vazia, menos se ela já tem planta', () => {
    const teams = (hasPlants: boolean): ClassDetails => ({
      ...school,
      students: [student('ana', 't-1'), student('bia', 't-2')],
      teams: [
        { id: 't-1', name: 'Equipe 1', hasPlants },
        { id: 't-2', name: 'Equipe 2', hasPlants: false },
      ],
    });
    const joined = { id: 't-2', name: 'Equipe 2', members: ['bia', 'ana'] };
    expect(moveStudent(teams(false), 'ana', 't-2')).toEqual([joined]);
    expect(moveStudent(teams(true), 'ana', 't-2')).toEqual([
      { id: 't-1', name: 'Equipe 1', members: [] },
      joined,
    ]);
  });
});

describe('turmas (T16) e turma (T17)', () => {
  it('as rotas', () => {
    expect(classRouteFromPath('/classes/c-1')).toEqual({ classId: 'c-1', activityId: null });
    expect(classRouteFromPath('/classes/c-1/activities/a-1/live')).toEqual({
      classId: 'c-1',
      activityId: 'a-1',
    });
    expect(classRouteFromPath('/classes')).toBeNull();
  });

  it('cria a turma e vai para ela; sem conta, leva a Entrar', async () => {
    const calls = fakeApi({
      'GET /api/classes': { json: { teaching: [], learning: [] } },
      'POST /api/classes': { status: 201, json: school },
    });
    window.history.replaceState(null, '', '/classes');
    const page = render(<ClassesPage />);
    await click(await screen.findByTestId('create-class'));
    fireEvent.change(screen.getByLabelText('Nome da turma'), { target: { value: ' Turma A ' } });
    await click(
      within(screen.getByTestId('class-dialog')).getByRole('button', { name: 'Criar turma' }),
    );
    expect(calls.at(-1)).toEqual({
      route: 'POST /api/classes',
      body: { name: 'Turma A', term: '' },
    });
    expect(window.location.pathname).toBe('/classes/c-1');
    page.unmount();

    act(() => setSession(visitorSession));
    render(<ClassesPage />);
    expect(window.location.pathname).toBe('/login');
  });

  it('o professor cria uma atividade com falha inicial sem aviso', async () => {
    const calls = fakeApi({
      'GET /api/classes/c-1': { json: school },
      'GET /api/scenarios': { json: scenarios },
      'POST /api/classes/c-1/activities': { status: 201, json: school },
    });
    render(<ClassPage classId="c-1" />);
    expect(await screen.findByTestId('class-code')).toHaveTextContent('4K9T-TQ2H');
    await click(screen.getByTestId('new-activity'));
    const dialog = within(screen.getByTestId('activity-dialog'));
    fireEvent.change(dialog.getByLabelText('Nome da atividade'), { target: { value: 'Prova' } });
    fireEvent.click(dialog.getByTestId('activity-per-team'));
    fireEvent.click(dialog.getByLabelText('Publicar o bloco de diagnóstico'));
    fireEvent.change(dialog.getByTestId('activity-fault-signal'), { target: { value: 'PT-101' } });
    fireEvent.change(dialog.getByLabelText('Falha'), { target: { value: 'drift' } });
    await click(dialog.getByRole('button', { name: 'Criar atividade' }));
    expect(calls.find((c) => c.route.startsWith('POST'))?.body).toEqual({
      name: 'Prova',
      scenarioId: 'caldeira',
      perTeam: true,
      format: 'counts27648',
      watchdogEnabled: false,
      diagnosticsEnabled: false,
      initialFault: { signal: 'PT-101', fault: 'drift', announced: false },
      opensUtc: null,
      closesUtc: null,
    });
    expect(toLocalInput(new Date(2026, 11, 5, 8, 30).toISOString())).toBe('2026-12-05T08:30');
  });

  it('o aluno abre a planta; sem equipe, sabe o que falta', async () => {
    const mine: ClassDetails = {
      ...school,
      teaching: false,
      code: null,
      students: [student('ana', null, true)],
      activities: [
        { ...activity, live: null },
        { ...activity, id: 'a-2', name: 'Em equipe', perTeam: true, live: null },
      ],
    };
    fakeApi({
      'GET /api/classes/c-1': { json: mine },
      'GET /api/scenarios': { json: scenarios },
      'POST /api/classes/c-1/activities/a-1/open': {
        json: { ...welcome.plant, id: 'p-7' } satisfies PlantSummary,
      },
    });
    render(<ClassPage classId="c-1" />);
    const team = within(await screen.findByRole('article', { name: 'Em equipe' }));
    expect(team.getByTestId('your-team')).toHaveTextContent('Peça ao professor');
    expect(team.queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('new-activity')).toBeNull();
    await click(screen.getByRole('button', { name: 'Abrir minha planta' }));
    expect(window.location.pathname).toBe('/plants/p-7');
  });

  it('uma turma que não existe mais diz isso', async () => {
    fakeApi({
      'GET /api/classes/c-1': failure(404, 'class-not-found'),
      'GET /api/scenarios': { json: scenarios },
    });
    render(<ClassPage classId="c-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Turma não encontrada');
  });
});

describe('painel do professor (T18, T19)', () => {
  const group = (key: string, changes: Partial<LiveGroup> = {}): LiveGroup => ({
    key,
    name: key,
    members: [],
    plantId: `p-${key}`,
    status: 'running',
    masters: ['10.0.0.1'],
    alarms: [],
    values: [0.6, 10],
    faults: [],
    waiting: 0,
    lastActivityUtc: null,
    ...changes,
  });
  const live = (groups: LiveGroup[], changes: Partial<ActivityLiveMessage> = {}) => ({
    protocolVersion: PlantSocketProtocol.version,
    className: 'Turma A',
    activityName: 'Malha de nível',
    scenarioId: 'caldeira',
    perTeam: false,
    status: 'open',
    closesUtc: null,
    signals: [
      { name: 'LT-101', unit: 'm', lrv: 0, urv: 1.2 },
      { name: 'PT-101', unit: 'bar', lrv: 0, urv: 16 },
    ],
    groups,
    ...changes,
  });
  const hidden = {
    signal: 'LT-101',
    fault: 'stuck',
    announced: false,
    sinceUtc: '2026-12-28T12:00:00Z',
    author: 'Ana',
  };
  const groups = [
    group('ana'),
    group('bia', { status: 'hibernated', masters: [], values: [], waiting: 1 }),
    group('caio', { alarms: [{ signal: 'LSHH-101', priority: 2 }] }),
    group('davi', { faults: [hidden] }),
    group('eva', { status: 'not-opened', plantId: null, masters: [], values: [] }),
    group('fabio', { masters: [] }),
  ];

  async function open(message = live(groups)) {
    const calls = fakeApi({
      'GET /api/scenarios': { json: scenarios },
      'POST /api/classes/c-1/activities/a-1/injections': { json: { applied: 4, waiting: 2 } },
      'POST /api/classes/c-1/activities/a-1/close': noContent,
    });
    render(
      <ActivityLivePage
        classId="c-1"
        activityId="a-1"
        options={{ createSocket: (url) => new FakeSocket(url) }}
      />,
    );
    await act(async () => {
      FakeSocket.last.open();
      push(message);
      await Promise.resolve();
    });
    return calls;
  }
  const push = (message: ActivityLiveMessage) =>
    FakeSocket.last.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  const tiles = () => screen.getAllByTestId('panel-tile').map((tile) => tile.dataset.group);

  it('mostra os anormais primeiro e os fechados por último, e filtra', async () => {
    await open();
    expect(FakeSocket.last.url).toMatch(/\/api\/classes\/c-1\/activities\/a-1\/live$/);
    expect(tiles()).toEqual(['caio', 'davi', 'fabio', 'ana', 'bia', 'eva']);
    expect(screen.getByTestId('panel-summary')).toHaveTextContent(
      '6 plantas · 4 em execução · 3 com mestre · 1 com alarme',
    );
    fireEvent.click(screen.getByTestId('panel-filter-closed'));
    expect(tiles()).toEqual(['bia', 'eva']);
    expect(screen.getByTestId('tile-waiting')).toHaveTextContent('Vai receber 1 injeção ao abrir');
    expect(groups.filter((g) => matches('noMaster', g)).map((g) => g.name)).toEqual(['fabio']);
    expect(severity(group('x', { status: 'faulted' }))).toBeLessThan(severity(group('y')));
  });

  it('injeta em todas só depois de confirmar, dizendo quantas recebem agora e quantas depois', async () => {
    const calls = await open();
    fireEvent.click(screen.getByTestId('inject-all'));
    fireEvent.change(screen.getByLabelText('Falha'), { target: { value: 'electronics' } });
    fireEvent.change(screen.getByLabelText('Duração'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('inject-announce'));
    await click(
      within(screen.getByTestId('inject-dialog')).getByRole('button', {
        name: 'Injetar em todas…',
      }),
    );
    const confirm = screen.getByTestId('inject-confirm');
    expect(confirm).toHaveTextContent('LT-101: falha de eletrônica');
    expect(confirm).toHaveTextContent('4 plantas em execução recebem agora.');
    expect(confirm).toHaveTextContent('2 plantas fechadas recebem quando os alunos as abrirem.');
    expect(calls.some((c) => c.route.startsWith('POST'))).toBe(false);
    await click(within(confirm).getByRole('button', { name: 'Injetar em todas' }));
    expect(calls.at(-1)?.body).toEqual({
      plantId: null,
      signal: 'LT-101',
      fault: 'electronics',
      durationSeconds: 300,
      announced: true,
      input: null,
      value: null,
    });
    expect(screen.getByTestId('toast')).toHaveTextContent(
      'Aplicado em 4 plantas. 2 recebem quando abrirem.',
    );
  });

  it('injeta um distúrbio numa planta, em unidade de engenharia, dentro da faixa', async () => {
    const calls = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Injetar… na planta de ana' }));
    const dialog = within(screen.getByTestId('inject-dialog'));
    fireEvent.click(dialog.getByTestId('inject-kind-disturbance'));
    fireEvent.change(dialog.getByTestId('inject-value'), { target: { value: '130' } });
    await click(dialog.getByRole('button', { name: 'Injetar' }));
    expect(dialog.getByText('Digite um número dentro da faixa.')).toBeInTheDocument();
    expect(calls.some((c) => c.route.startsWith('POST'))).toBe(false);
    fireEvent.change(dialog.getByTestId('inject-value'), { target: { value: '12,5' } });
    await click(dialog.getByRole('button', { name: 'Injetar' }));
    expect(calls.at(-1)?.body).toMatchObject({
      plantId: 'p-ana',
      signal: null,
      input: 'FV-103_command',
      value: 0.125,
    });
  });

  it('retira a falha de uma planta e encerra a atividade com confirmação', async () => {
    const calls = await open();
    await click(screen.getByRole('button', { name: 'Remover falha' }));
    expect(calls.at(-1)?.body).toMatchObject({ plantId: 'p-davi', signal: 'LT-101', fault: null });
    fireEvent.click(screen.getByRole('button', { name: 'Ações' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Encerrar a atividade…' }));
    await click(
      within(screen.getByTestId('panel-confirm')).getByRole('button', { name: 'Encerrar' }),
    );
    expect(calls.at(-1)?.route).toBe('POST /api/classes/c-1/activities/a-1/close');
    act(() => push(live(groups, { status: 'closed' })));
    expect(screen.getByTestId('inject-all')).toBeDisabled();
  });

  it('reconecta sozinho e, com outra versão do servidor, pede para recarregar', async () => {
    vi.useFakeTimers();
    try {
      await open();
      act(() => FakeSocket.last.drop());
      expect(screen.getByTestId('class-panel')).toHaveAttribute('data-connection', 'reconnecting');
      expect(tiles()).toHaveLength(6); // os últimos valores continuam à vista
      act(() => void vi.advanceTimersByTime(1000));
      expect(FakeSocket.instances).toHaveLength(2);
      act(() => push(live(groups)));
      expect(screen.getByTestId('class-panel')).toHaveAttribute('data-connection', 'connected');
      act(() => push(live(groups, { protocolVersion: PlantSocketProtocol.version + 1 })));
      expect(screen.getByRole('alert')).toHaveTextContent('O site foi atualizado');
    } finally {
      vi.useRealTimers();
    }
  });
});
