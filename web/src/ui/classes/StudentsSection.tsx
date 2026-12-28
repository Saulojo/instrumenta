import { Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  Notice,
  Select,
  Table,
} from '../../design/components';
import { removeStudent, setTeams } from '../../net/classes';
import type { ClassDetails, ClassStudentInfo, TeamAssignment } from '../../net/contracts.generated';
import type { Action } from '../account/useAction';
import { apiErrorText } from '../format';

/** As equipes como estão, para mandar de volta com uma mudança (a API troca todas de uma vez, D88). */
export function currentTeams(school: ClassDetails): TeamAssignment[] {
  return school.teams.map((team) => ({
    id: team.id,
    name: team.name,
    members: school.students.filter((s) => s.teamId === team.id).map((s) => s.accountId),
  }));
}

/** Tira o aluno da equipe em que está e o põe em `teamId` (vazio para nenhuma); as equipes vazias somem. */
export function moveStudent(school: ClassDetails, accountId: string, teamId: string) {
  return withoutEmpty(
    school,
    currentTeams(school).map((team) => {
      const others = (team.members ?? []).filter((m) => m !== accountId);
      return { ...team, members: team.id === teamId ? [...others, accountId] : others };
    }),
  );
}

/** Uma equipe sem ninguém só fica se já tem planta, que é dela. */
function withoutEmpty(school: ClassDetails, teams: TeamAssignment[]): TeamAssignment[] {
  return teams.filter(
    (team) => team.members?.length || school.teams.find((x) => x.id === team.id)?.hasPlants,
  );
}

/** Primeiro nome "Equipe N" que ainda não existe. */
function nextTeamName(taken: Set<string>, nameOf: (n: number) => string): string {
  let n = 1;
  while (taken.has(nameOf(n))) n++;
  taken.add(nameOf(n));
  return nameOf(n);
}

/**
 * Forma equipes de `size` alunos com quem ainda não está em nenhuma, na ordem da lista. Se sobrar gente para menos
 * de uma equipe, ela fica menor.
 */
export function formTeams(
  school: ClassDetails,
  size: number,
  nameOf: (n: number) => string,
): TeamAssignment[] {
  const free = school.students.filter((s) => s.teamId === null).map((s) => s.accountId);
  const taken = new Set(school.teams.map((team) => team.name));
  const teams = currentTeams(school);
  for (let i = 0; i < free.length; i += size) {
    teams.push({
      id: null,
      name: nextTeamName(taken, nameOf),
      members: free.slice(i, i + size),
    });
  }
  return teams;
}

const newTeam = 'new';

/** Alunos e equipes da turma (T17): o professor monta as equipes e tira alunos. */
export function StudentsSection({
  school,
  action,
  perform,
}: {
  school: ClassDetails;
  action: Action;
  /** Executa e atualiza a turma. */
  perform: (change: () => Promise<void>) => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation();
  const [size, setSize] = useState('2');
  const [removing, setRemoving] = useState<ClassStudentInfo | null>(null);
  const nameOf = (n: number) =>
    t('classes.teams.defaultName', { number: String(n).padStart(2, '0') });
  const free = school.students.filter((s) => s.teamId === null).length;
  const teamSize = Number(size);
  const validSize = Number.isInteger(teamSize) && teamSize >= 1 && teamSize <= school.maxStudents;
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short' });

  const save = (teams: TeamAssignment[]) => void perform(() => setTeams(school.id, { teams }));

  function choose(student: ClassStudentInfo, value: string) {
    if (value !== newTeam) return save(moveStudent(school, student.accountId, value));
    const name = nextTeamName(new Set(school.teams.map((team) => team.name)), nameOf);
    save([
      ...moveStudent(school, student.accountId, ''),
      { id: null, name, members: [student.accountId] },
    ]);
  }

  if (school.students.length === 0) return <p>{t('classes.noStudents')}</p>;
  return (
    <div className="class-section">
      <form
        className="class-row class-row--end"
        onSubmit={(event) => {
          event.preventDefault();
          if (validSize) save(formTeams(school, teamSize, nameOf));
        }}
      >
        <Field label={t('classes.teams.size')}>
          <Input
            type="number"
            min={1}
            max={school.maxStudents}
            required
            className="class-size"
            value={size}
            onChange={(event) => setSize(event.target.value)}
          />
        </Field>
        <Button
          type="submit"
          icon={Users}
          disabled={action.busy || free === 0 || !validSize}
          data-testid="form-teams"
        >
          {t('classes.teams.form')}
        </Button>
        <span className="class-muted" role="status">
          {free === 0 ? t('classes.teams.allPlaced') : t('classes.teams.free', { count: free })}
        </span>
      </form>
      <Table
        caption={t('classes.sections.students', { count: school.students.length })}
        captionHidden
      >
        <thead>
          <tr>
            <th scope="col">{t('classes.columns.student')}</th>
            <th scope="col">{t('classes.columns.team')}</th>
            <th scope="col">{t('classes.columns.joined')}</th>
            <th scope="col">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {school.students.map((student) => (
            <tr key={student.accountId} data-testid="student-row">
              <th scope="row">{student.name}</th>
              <td>
                <Select
                  aria-label={t('classes.teams.of', { name: student.name })}
                  value={student.teamId ?? ''}
                  disabled={action.busy}
                  onChange={(event) => choose(student, event.target.value)}
                >
                  <option value="">{t('classes.teams.none')}</option>
                  {school.teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                  <option value={newTeam}>{t('classes.teams.new')}</option>
                </Select>
              </td>
              <td>{date.format(new Date(student.joinedUtc))}</td>
              <td>
                <Button
                  size="sm"
                  icon={Trash2}
                  disabled={action.busy}
                  aria-label={t('classes.removeStudent', { name: student.name })}
                  onClick={() => setRemoving(student)}
                >
                  {t('classes.remove')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}
      {removing && (
        <ConfirmDialog
          open
          title={t('classes.removeTitle')}
          confirmLabel={t('classes.remove')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null);
            void perform(() => removeStudent(school.id, removing.accountId));
          }}
        >
          <p>
            <Trans
              i18nKey="classes.removeText"
              values={{ name: removing.name }}
              components={{ strong: <strong /> }}
            />
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
