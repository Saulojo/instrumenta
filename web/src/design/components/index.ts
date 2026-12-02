// Componentes do sistema de design (Etapa D2). Catálogo: npm run catalog.
export { Button, ButtonLink, type ButtonProps, type ButtonLinkProps } from './Button';
export { ConfirmDialog, Dialog, type ConfirmDialogProps, type DialogProps } from './Dialog';
export {
  Checkbox,
  ChoiceGroup,
  Field,
  Input,
  SegmentedControl,
  Select,
  Switch,
  type Choice,
  type SegmentedOption,
} from './Field';
export { Menu, MenuButton, type MenuAction, type MenuEntry } from './Menu';
export { Notice, type NoticeTone } from './Notice';
export { Chip, Mark, Panel, SectionLabel, type MarkKind } from './Panel';
export { Popover } from './Popover';
export { Table } from './Table';
export { moveTab, TabStrip, type StripTab } from './TabStrip';
export { ToastProvider, toastDurationMs, useToast } from './Toast';
