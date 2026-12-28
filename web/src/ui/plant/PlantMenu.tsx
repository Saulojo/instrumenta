import {
  ChevronDown,
  ExternalLink,
  GraduationCap,
  House,
  LayoutList,
  LogIn,
  Pencil,
  Plus,
} from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, type MenuEntry } from '../../design/components';
import { useDismiss } from '../../design/components/useDismiss';
import { Icon } from '../../design/Icon';
import { useTheme } from '../../design/theme';
import { AccountsStatuses, type AccountSummary } from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { classesPath, docsPath, loginPath, plantsPath, scenariosPath } from '../links';
import { navigate } from '../navigation';
import { themeMenuItems } from '../shell/ThemeMenu';

export interface PlantMenuProps {
  /** Nome da planta (ex.: "Caldeira com tubulão (temporária)"). */
  name: string;
  scenarioName: string;
  port: number | null;
  /** Conta de quem usa; nula para visitantes. */
  account: AccountSummary | null;
  /** Renomear: só numa planta salva. */
  onRename?: (() => void) | undefined;
  /** Se a planta fica salva ao sair; o padrão é a que se pode renomear. */
  saved?: boolean | undefined;
}

/**
 * Menu da planta (T24), no nome da planta na barra de abas: sair (para Minhas plantas ou o início), abrir outra
 * planta, turmas, renomear a planta salva, entrar, ajuda e tema. Avisa que sair não desliga a planta. O idioma
 * entra com a Etapa 13.
 */
export function PlantMenu({ name, scenarioName, port, account, onRename, saved }: PlantMenuProps) {
  const { t } = useTranslation();
  const { preference } = useTheme();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(anchor, open, () => setOpen(false));

  const items: MenuEntry[] = [
    account
      ? {
          id: 'my-plants',
          label: t('nav.myPlants'),
          icon: LayoutList,
          onSelect: () => navigate(plantsPath),
        }
      : { id: 'home', label: t('plantBar.home'), icon: House, onSelect: () => navigate('/') },
    {
      id: 'scenarios',
      label: t('plantBar.openOther'),
      icon: Plus,
      onSelect: () => navigate(scenariosPath),
    },
    ...(account
      ? [
          {
            id: 'classes',
            label: t('nav.classes'),
            icon: GraduationCap,
            onSelect: () => navigate(classesPath),
          },
        ]
      : []),
    ...(session?.accounts === AccountsStatuses.enabled && !account
      ? [
          {
            id: 'sign-in',
            label: t('plantBar.signIn'),
            icon: LogIn,
            onSelect: () => navigate(loginPath),
          },
        ]
      : []),
    ...(onRename
      ? [{ id: 'rename', label: t('plantBar.rename'), icon: Pencil, onSelect: onRename }]
      : []),
    'separator',
    {
      id: 'help',
      label: t('nav.docs'),
      icon: ExternalLink,
      hint: t('common.opensNewTab'),
      href: docsPath,
      target: '_blank',
    },
    'separator',
    ...themeMenuItems(t, preference),
  ];

  return (
    <span ref={anchor} className="ui-popover-anchor plant-menu">
      <button
        ref={button}
        type="button"
        className="plant-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid="plant-menu"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="plant-menu__name">{name}</span>
        <Icon icon={ChevronDown} size={16} />
      </button>
      {open && (
        <div id={menuId} className="ui-popover plant-menu__popover">
          <div className="plant-menu__header">
            <strong>{name}</strong>
            <span className="plant-menu__meta">
              {port === null
                ? scenarioName
                : t('plantBar.scenarioPort', { scenario: scenarioName, port })}
            </span>
          </div>
          <Menu
            label={t('plantBar.menu')}
            items={items}
            onClose={(reason) => {
              setOpen(false);
              if (reason !== 'tab') button.current?.focus();
            }}
          />
          <p className="plant-menu__hint">
            {(saved ?? Boolean(onRename)) ? t('plantBar.leaveSavedHint') : t('plantBar.leaveHint')}
          </p>
        </div>
      )}
    </span>
  );
}
