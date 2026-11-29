import { Check, Moon, Sun, SunMoon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MenuButton, type MenuEntry } from '../../design/components';
import { setThemePreference, useTheme, type ThemePreference } from '../../design/theme';

const options = [
  { value: 'system', key: 'auto' },
  { value: 'light', key: 'light' },
  { value: 'dark', key: 'dark' },
] as const satisfies readonly { value: ThemePreference; key: string }[];

/** Escolha do tema: automático (o do sistema), claro ou escuro. O nome do botão diz o tema escolhido. */
export function ThemeMenu() {
  const { t } = useTranslation();
  const { preference, theme } = useTheme();
  const current = options.find((o) => o.value === preference) ?? options[0];
  const label = t('plantBar.themeValue', { theme: t(`plantBar.themes.${current.key}`) });
  const items: MenuEntry[] = options.map((option) => ({
    id: option.value,
    label: t(`plantBar.themes.${option.key}`),
    icon: option.value === preference ? Check : undefined,
    onSelect: () => setThemePreference(option.value),
    testId: `theme-${option.value}`,
  }));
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
