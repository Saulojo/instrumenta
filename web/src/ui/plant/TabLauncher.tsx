import { ExternalLink, Gauge, Plus, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, Input, Popover, SectionLabel } from '../../design/components';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { ioMapPath } from '../navigation';
import { tabIcons, toolTabIds, type PlantTabId, type ToolTabId } from './tabs';

export interface LauncherInstrument {
  signal: string;
  /** Nome de tela (ex.: "LT-101 · Nível do tubulão"). */
  label: string;
}

export interface TabLauncherProps {
  plantId: string;
  openTabs: readonly PlantTabId[];
  instruments: readonly LauncherInstrument[];
  onOpenTool: (id: ToolTabId) => void;
  onOpenInstrument: (signal: string) => void;
}

/** Texto para a busca: minúsculo e sem acento ("formato" acha "Formato analógico"). */
export function searchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

interface LauncherEntry {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  open: boolean;
}

/**
 * Menu de nova aba (T23), no + da barra de abas: busca e um clique por ferramenta. Ferramenta já aberta: o
 * clique vai para a aba dela. Instrumento: abre o detalhe (T07) na aba Processo. O Mapa de I/O abre a página
 * de impressão numa aba do navegador.
 */
export function TabLauncher({
  plantId,
  openTabs,
  instruments,
  onOpenTool,
  onOpenInstrument,
}: TabLauncherProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const searchId = useId();

  const wanted = searchText(query.trim());
  const matches = (...texts: string[]) =>
    wanted === '' || texts.some((text) => searchText(text).includes(wanted));

  const tools: LauncherEntry[] = toolTabIds.map((id) => ({
    id,
    name: t(`launcher.tools.${id}.name`),
    description: t(`launcher.tools.${id}.description`),
    icon: tabIcons[id],
    open: openTabs.includes(id),
  }));
  const ioMap: LauncherEntry = {
    id: 'ioMap',
    name: t('launcher.tools.ioMap.name'),
    description: t('launcher.tools.ioMap.description'),
    icon: ExternalLink,
    open: false,
  };
  const shownTools = tools.filter((tool) => matches(tool.name, tool.description));
  const showIoMap = matches(ioMap.name, ioMap.description);
  const shownInstruments = instruments.filter((i) => matches(i.signal, i.label));
  const nothing = shownTools.length === 0 && !showIoMap && shownInstruments.length === 0;

  function close(returnFocus: boolean) {
    setOpen(false);
    setQuery('');
    if (returnFocus) button.current?.focus();
  }

  const body = (entry: LauncherEntry) => (
    <>
      <span className="launcher__icon">
        <Icon icon={entry.icon} />
      </span>
      <span className="launcher__text">
        <strong className="launcher__name">
          {entry.name}
          {entry.open && <Chip className="launcher__badge">{t('launcher.openBadge')}</Chip>}
        </strong>
        <span className="launcher__description">{entry.description}</span>
      </span>
    </>
  );

  return (
    <span ref={anchor} className="ui-popover-anchor">
      <button
        ref={button}
        type="button"
        className={cx(
          'ui-tabstrip__icon-button',
          'ui-tabstrip__add',
          open && 'ui-tabstrip__add--open',
        )}
        aria-label={t('plantBar.newTab')}
        title={t('plantBar.newTab')}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        data-testid="new-tab"
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <Icon icon={Plus} />
      </button>
      <Popover
        open={open}
        onClose={() => close(true)}
        label={t('launcher.title')}
        anchorRef={anchor}
        id={popoverId}
        className="launcher"
      >
        <div className="launcher__header">
          <strong className="launcher__title">{t('launcher.title')}</strong>
          <span className="launcher__hint">{t('launcher.escHint')}</span>
        </div>
        <label htmlFor={searchId} className="ui-visually-hidden">
          {t('launcher.searchLabel')}
        </label>
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder={t('launcher.searchPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
          data-testid="launcher-search"
        />

        {(shownTools.length > 0 || showIoMap) && (
          <>
            <SectionLabel>{t('launcher.groupTools')}</SectionLabel>
            <ul className="launcher__grid">
              {shownTools.map((tool) => (
                <li key={tool.id}>
                  <button
                    type="button"
                    className="launcher__item"
                    data-testid={`launch-${tool.id}`}
                    onClick={() => {
                      close(false);
                      onOpenTool(tool.id as ToolTabId);
                    }}
                  >
                    {body(tool)}
                  </button>
                </li>
              ))}
              {showIoMap && (
                <li>
                  <a
                    className="launcher__item"
                    href={ioMapPath(plantId)}
                    target="_blank"
                    rel="noopener"
                    data-testid="launch-io-map"
                    onClick={() => close(false)}
                  >
                    {body(ioMap)}
                    <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
                  </a>
                </li>
              )}
            </ul>
          </>
        )}

        {shownInstruments.length > 0 && (
          <>
            <SectionLabel>{t('launcher.groupInstruments')}</SectionLabel>
            <ul className="launcher__grid launcher__grid--instruments">
              {shownInstruments.map((instrument) => (
                <li key={instrument.signal}>
                  <button
                    type="button"
                    className="launcher__item launcher__item--instrument"
                    aria-label={instrument.label}
                    data-testid={`launch-instrument-${instrument.signal}`}
                    onClick={() => {
                      close(false);
                      onOpenInstrument(instrument.signal);
                    }}
                  >
                    <Icon icon={Gauge} size={18} />
                    <strong className="ui-value">{instrument.signal}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {nothing && (
          <p className="launcher__empty" role="status">
            {t('launcher.noResults', { query: query.trim() })}
          </p>
        )}
        <p className="launcher__footer">{t('launcher.footer')}</p>
      </Popover>
    </span>
  );
}
