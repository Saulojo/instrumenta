import { ChevronDown, ExternalLink, House, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, type MenuEntry } from '../../design/components';
import { useDismiss } from '../../design/components/useDismiss';
import { Icon } from '../../design/Icon';
import { useTheme } from '../../design/theme';
import { guidesUrl, scenariosPath } from '../links';
import { navigate } from '../navigation';
import { themeMenuItems } from '../shell/ThemeMenu';

export interface PlantMenuProps {
  /** Nome da planta (ex.: "Caldeira com tubulão (temporária)"). */
  name: string;
  scenarioName: string;
  port: number | null;
}

/**
 * Menu da planta (T24), no nome da planta na barra de abas: sair para o início, abrir outra planta, ajuda e
 * tema. Avisa que sair não desliga a planta. Minhas plantas, Turmas, renomear, idioma e conta entram com as
 * Etapas 10 a 13.
 */
export function PlantMenu({ name, scenarioName, port }: PlantMenuProps) {
  const { t } = useTranslation();
  const { preference } = useTheme();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(anchor, open, () => setOpen(false));

  const items: MenuEntry[] = [
    { id: 'home', label: t('plantBar.home'), icon: House, onSelect: () => navigate('/') },
    {
      id: 'scenarios',
      label: t('plantBar.openOther'),
      icon: Plus,
      onSelect: () => navigate(scenariosPath),
    },
    'separator',
    {
      id: 'help',
      label: t('nav.help'),
      icon: ExternalLink,
      hint: t('common.opensNewTab'),
      href: guidesUrl,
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
          <p className="plant-menu__hint">{t('plantBar.leaveHint')}</p>
        </div>
      )}
    </span>
  );
}
