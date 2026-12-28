import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Notice } from '../../design/components';
import { createClass, fetchClasses } from '../../net/classes';
import type { ClassSummary } from '../../net/contracts.generated';
import { RequireAccount } from '../account/RequireAccount';
import { AppLink } from '../AppLink';
import { apiErrorText } from '../format';
import { classesPath, classPath } from '../links';
import { navigate } from '../navigation';
import { CodeForm } from '../share/CodeForm';
import { ClassNameDialog } from './ClassNameDialog';
import { LiveCounts } from './LiveCounts';
import { usePolled } from './usePolled';
import './classes.css';

/** Turmas (T16): as que a pessoa leciona, as em que é aluna e o campo de código, de turma ou de planta. */
export function ClassesPage() {
  return <RequireAccount path={classesPath}>{() => <Classes />}</RequireAccount>;
}

function Classes() {
  const { t } = useTranslation();
  const { data, error } = usePolled(fetchClasses);
  const [creating, setCreating] = useState(false);
  return (
    <div className="page">
      <header className="page__header class-header">
        <h1 className="page__title">{t('classes.heading')}</h1>
        <Button
          variant="primary"
          icon={Plus}
          data-testid="create-class"
          onClick={() => setCreating(true)}
        >
          {t('classes.create')}
        </Button>
      </header>
      {error && <Notice live="alert">{apiErrorText(t, error)}</Notice>}
      {!data && !error && <p role="status">{t('common.loading')}</p>}
      {data && (
        <>
          <section className="class-section" aria-labelledby="classes-learning">
            <h2 id="classes-learning" className="class-section__title">
              {t('classes.learning')}
            </h2>
            <CodeForm />
            {data.learning.length === 0 ? (
              <p>{t('classes.notStudent')}</p>
            ) : (
              <ClassCards classes={data.learning} />
            )}
          </section>
          <section className="class-section" aria-labelledby="classes-teaching">
            <h2 id="classes-teaching" className="class-section__title">
              {t('classes.teaching')}
            </h2>
            {data.teaching.length === 0 ? (
              <p>{t('classes.notTeacher')}</p>
            ) : (
              <ClassCards classes={data.teaching} />
            )}
          </section>
        </>
      )}
      {creating && (
        <ClassNameDialog
          title={t('classes.create')}
          confirmLabel={t('classes.create')}
          hint={t('classes.createHint')}
          onSubmit={async (values) => navigate(classPath((await createClass(values)).id))}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}

function ClassCards({ classes }: { classes: readonly ClassSummary[] }) {
  const { t } = useTranslation();
  return (
    <ul className="class-cards">
      {classes.map((school) => (
        <li key={school.id}>
          <AppLink to={classPath(school.id)} className="class-card" data-testid="class-card">
            <strong className="class-card__name">{school.name}</strong>
            <span className="class-muted">
              {[
                school.term,
                school.live ? null : t('classes.teacher', { name: school.teacherName }),
                t('classes.students', { count: school.students }),
                t('classes.activities', { count: school.activities }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {school.live && <LiveCounts live={school.live} />}
          </AppLink>
        </li>
      ))}
    </ul>
  );
}
