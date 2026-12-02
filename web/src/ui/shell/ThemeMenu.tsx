import { Check, Moon, Sun, SunMoon } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { MenuButton, type MenuEntry } from '../../design/components';
import { setThemePreference, useTheme, type ThemePreference } from '../../design/theme';

const options = [
  { value: 'system', key: 'auto' },
  { value: 'light', key: 'light' },
  { value: 'dark', key: 'dark' },
] as const satisfies readonly { value: ThemePreference; key: string }[];

/** Nome do tema escolhido (ex.: "Tema: automático"). */
export function themeLabel(t: TFunction, preference: ThemePreference): string {
  const current = options.find((o) => o.value === preference) ?? options[0];
  return t('plantBar.themeValue', { theme: t(`plantBar.themes.${current.key}`) });
}

/** Itens de escolha do tema (automático, claro, escuro), para este menu e o menu da planta (T24). */
export function themeMenuItems(t: TFunction, preference: ThemePreference): MenuEntry[] {
  return options.map((option) => ({
    id: `theme-${option.value}`,
    label: themeLabel(t, option.value),
    icon: option.value === preference ? Check : undefined,
    checked: option.value === preference,
    onSelect: () => setThemePreference(option.value),
    testId: `theme-${option.value}`,
  }));
}

/** Escolha do tema: automático (o do sistema), claro ou escuro. O nome do botão diz o tema escolhido. */
export function ThemeMenu() {
  const { t } = useTranslation();
  const { preference, theme } = useTheme();
  const label = themeLabel(t, preference);
  const items = themeMenuItems(t, preference);
  const icon = preference === 'system' ? SunMoon : theme === 'dark' ? Moon : Sun;
  return (
    <MenuButton
      items={items}
      icon={icon}
      iconOnly
      variant="ghost"
      size="sm"
      alignEnd
      menuLabel={label}
      data-testid="theme-menu"
    >
      {label}
    </MenuButton>
  );
}
