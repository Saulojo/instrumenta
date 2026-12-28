import { fixedNow, memberSession, plantId } from './harness';

/** Turma de exemplo (Etapa 12), com dados fixos, para as telas T16 a T19. */
const ago = (minutes: number) => new Date(fixedNow.getTime() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(fixedNow.getTime() + minutes * 60_000).toISOString();

export const classId = 'c1a55000-0000-4000-8000-000000000001';
export const activityId = 'ac710000-0000-4000-8000-000000000001';

const names = ['Ana Souza', 'Bia Lima', 'Caio Reis', 'Davi Nogueira', 'Eva Prado', 'Fábio Melo'];
const teams = ['Equipe 01', 'Equipe 02', 'Equipe 03'].map((name, i) => ({
  id: `t-${i + 1}`,
  name,
  hasPlants: i < 2,
}));

const activity = (changes: object) => ({
  id: activityId,
  name: 'Malha de nível LIC-101',
  scenarioId: 'caldeira',
  perTeam: true,
  format: 'counts27648',
  watchdogEnabled: false,
  diagnosticsEnabled: false,
  initialFault: null,
  opensUtc: null,
  closesUtc: ahead(90),
  status: 'open',
  groups: 3,
  plants: 2,
  live: { running: 2, withMaster: 2, withAlarm: 1 },
  plantId: null,
  ...changes,
});

export const teacherClass = {
  id: classId,
  name: 'Controle de Processos · turma A',
  term: '2026/2',
  teaching: true,
  teacherName: memberSession.account.displayName,
  code: '7K9T-M2QX',
  students: names.slice(1).map((name, i) => ({
    accountId: `s-${i}`,
    name,
    teamId: i < 4 ? `t-${Math.floor(i / 2) + 1}` : null,
    joinedUtc: ago(3000 + i),
    you: false,
  })),
  teams: teams.slice(0, 2),
  activities: [
    activity({}),
    activity({
      id: 'ac710000-0000-4000-8000-000000000002',
      name: 'Malha de pressão PIC-101 com falha',
      perTeam: false,
      diagnosticsEnabled: true,
      initialFault: { signal: 'FT-102', fault: 'stuck', announced: false },
      opensUtc: ahead(2880),
      closesUtc: null,
      status: 'scheduled',
      groups: 5,
      plants: 0,
      live: { running: 0, withMaster: 0, withAlarm: 0 },
    }),
  ],
  maxStudents: 60,
};

export const studentClass = {
  ...teacherClass,
  teaching: false,
  teacherName: 'Rita Campos',
  code: null,
  students: [
    {
      accountId: memberSession.account.id,
      name: 'Ana Souza',
      teamId: 't-1',
      joinedUtc: ago(3000),
      you: true,
    },
    { accountId: 's-1', name: 'Bia Lima', teamId: 't-1', joinedUtc: ago(2990), you: false },
  ],
  teams: teams.slice(0, 1),
  activities: teacherClass.activities.map((a) => ({
    ...a,
    live: null,
    initialFault: null,
    plantId,
  })),
};

const summary = (school: typeof teacherClass | typeof studentClass, live: object | null) => ({
  id: school.id,
  name: school.name,
  term: school.term,
  teacherName: school.teacherName,
  students: 24,
  activities: 2,
  live,
});
export const classes = {
  teaching: [
    summary(teacherClass, { running: 11, withMaster: 9, withAlarm: 2 }),
    {
      ...summary(teacherClass, { running: 0, withMaster: 0, withAlarm: 0 }),
      id: 'c-2',
      name: 'Controle de Processos · turma B',
    },
  ],
  learning: [{ ...summary(studentClass, null), id: 'c-3', name: 'Instrumentação Industrial' }],
};

const group = (n: number, changes: object = {}) => ({
  key: `g-${n}`,
  name: `Equipe ${String(n).padStart(2, '0')}`,
  members: [names[(2 * n) % 6], names[(2 * n + 1) % 6]],
  plantId: `p-${n}`,
  status: 'running',
  masters: [`200.18.4.${40 + n}`],
  alarms: [],
  values: [0.58 + n / 100, 9.9 + n / 20],
  faults: [],
  waiting: 0,
  lastActivityUtc: ago(1),
  ...changes,
});

/** Painel com um caso de cada: alarme, falha avisada, falha escondida, pausada, sem mestre, hibernada e não aberta. */
export const live = {
  protocolVersion: 7,
  className: teacherClass.name,
  activityName: 'Malha de nível LIC-101',
  scenarioId: 'caldeira',
  perTeam: true,
  status: 'open',
  closesUtc: ahead(90),
  signals: [
    { name: 'LT-101', unit: 'm', lrv: 0, urv: 1.2 },
    { name: 'PT-101', unit: 'bar', lrv: 0, urv: 16 },
  ],
  groups: [
    group(1),
    group(2, { masters: [] }),
    group(3, {
      values: [-0.03, 10.1],
      faults: [
        {
          signal: 'LT-101',
          fault: 'openSensor',
          announced: false,
          sinceUtc: ago(4),
          author: 'Ana Souza',
        },
      ],
    }),
    group(4, { alarms: [{ signal: 'LSHH-101', priority: 2 }], values: [0.95, 10.4] }),
    group(5, { status: 'paused' }),
    group(6),
    group(7, {
      alarms: [
        { signal: 'watchdog', priority: 1 },
        { signal: 'PSH-101', priority: 2 },
      ],
      values: [0.6, 12.9],
    }),
    group(8, {
      status: 'hibernated',
      masters: [],
      values: [],
      waiting: 1,
      lastActivityUtc: ago(55),
    }),
    group(9, {
      status: 'not-opened',
      plantId: null,
      masters: [],
      values: [],
      waiting: 1,
      lastActivityUtc: null,
    }),
    group(10),
  ],
};
