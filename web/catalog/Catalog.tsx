import {
  ChartLine,
  Check,
  Download,
  FileText,
  House,
  Pause,
  Plus,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Button,
  ButtonLink,
  Checkbox,
  ChoiceGroup,
  Chip,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  Mark,
  Menu,
  MenuButton,
  moveTab,
  Notice,
  Panel,
  Popover,
  SectionLabel,
  SegmentedControl,
  Select,
  Switch,
  Table,
  TabStrip,
  ToastProvider,
  useToast,
  type MenuEntry,
  type StripTab,
} from '../src/design/components';
import { tokens, type ThemeName } from '../src/design/tokens';
import { Logo } from '../src/ui/shell/Logo';
import { processSections } from './processSections';
import type { SectionSpec } from './types';

/*
 * Catálogo do sistema de design (Etapa D2). Ferramenta de desenvolvimento, fora do site publicado: os textos
 * daqui são de exemplo e não passam pelos arquivos de idioma; os textos próprios dos componentes (Fechar,
 * Cancelar, nomes das abas) vêm de src/locales, como no site.
 *
 * Cada seção aparece duas vezes, no tema claro e no escuro (data-theme num trecho da página), e cada cópia tem
 * o próprio estado. Os testes de captura (parte G) fotografam cada seção por data-testid.
 */

const themes: { id: ThemeName; name: string }[] = [
  { id: 'light', name: 'Tema claro' },
  { id: 'dark', name: 'Tema escuro' },
];

export function Catalog() {
  return (
    <ToastProvider>
      <div className="catalog">
        <header className="catalog__header">
          <h1 className="catalog__title">Catálogo do sistema de design</h1>
          <p className="catalog__intro">
            Instrumenta · Etapa D2. Tokens de <code>docs/design/tokens.json</code>; componentes de{' '}
            <code>web/src/design/components</code>. Cada seção nos temas claro e escuro.
          </p>
          <nav aria-label="Seções do catálogo">
            <ul className="catalog__toc">
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main>
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="catalog__section"
              aria-labelledby={`${section.id}-title`}
              data-testid={`section-${section.id}`}
            >
              <h2 id={`${section.id}-title`} className="catalog__section-title">
                {section.title}
              </h2>
              <p className="catalog__section-description">{section.description}</p>
              <div className="catalog__themes">
                {themes.map((theme) => (
                  <div
                    key={theme.id}
                    data-theme={theme.id}
                    className="catalog__theme"
                    data-testid={`section-${section.id}-${theme.id}`}
                  >
                    <p className="catalog__theme-name">{theme.name}</p>
                    {section.render(theme.id)}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </main>
      </div>
    </ToastProvider>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="catalog__row">{children}</div>;
}

function Stack({ children }: { children: ReactNode }) {
  return <div className="catalog__stack">{children}</div>;
}

function cssVar(name: string, value: string): CSSProperties {
  return { [name]: value } as CSSProperties;
}

const uiSections: SectionSpec[] = [
  {
    id: 'logo',
    title: 'Logotipo',
    description:
      'D61: a malha de controle em volta do tubulão, com o nome. Traço em --color-text e nível em --color-accent; arquivos e favicon em docs/design/logo.',
    render: () => <Logo />,
  },
  {
    id: 'colors',
    title: 'Cores',
    description:
      'Tokens --color-*. Cinza para o normal; cor só para alarme (vermelho P1, laranja P2, amarelo P3), forçado (magenta) e falha (ciano-escuro). O acento azul marca o que é clicável.',
    render: (theme) => (
      <ul className="catalog__swatches">
        {Object.entries(tokens.color[theme]).map(([key, value]) => (
          <li key={key} className="catalog__swatch-item">
            <span
              className="catalog__swatch"
              style={cssVar('--swatch', `var(--color-${key})`)}
              aria-hidden="true"
            />
            <span className="catalog__swatch-name">{key}</span>
            <span className="catalog__swatch-value">{value}</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: 'typography',
    title: 'Tipografia',
    description:
      'IBM Plex Sans na interface e IBM Plex Mono em valores, endereços e tags (dígitos de mesma largura).',
    render: () => (
      <Stack>
        {Object.keys(tokens['font-size']).map((size) => (
          <p
            key={size}
            className="catalog__type-sample"
            style={cssVar('--sample-size', `var(--font-size-${size})`)}
          >
            <span className="catalog__type-token">font-size-{size}</span> Caldeira com tubulão
          </p>
        ))}
        <SectionLabel>Rótulo de seção</SectionLabel>
        <p className="catalog__mono-sample">LT-101 0,512 m · PT-101 10,03 bar · 40001 · 0x0B</p>
      </Stack>
    ),
  },
  {
    id: 'buttons',
    title: 'Botões',
    description:
      'Principal (uma ação por tela), secundário e fantasma; tamanhos sm, md e lg. Só ícone apenas no ⌂ e nos botões de aba.',
    render: () => (
      <Stack>
        <Row>
          <Button variant="primary">Abrir planta</Button>
          <Button>Aplicar</Button>
          <Button variant="ghost">Desfazer</Button>
          <Button disabled>Desabilitado</Button>
        </Row>
        <Row>
          <Button size="sm" icon={Pause}>
            Pausar
          </Button>
          <Button icon={RotateCcw}>Reiniciar…</Button>
          <Button size="lg" variant="primary" icon={Plus}>
            Experimentar sem conta
          </Button>
        </Row>
        <Row>
          <Button icon={House} iconOnly variant="ghost">
            Sair da planta para o início
          </Button>
          <ButtonLink href="#buttons" icon={Download}>
            Baixar ensaio (CSV)
          </ButtonLink>
          <ButtonLink href="#buttons" icon={Share2} variant="ghost">
            Compartilhar
          </ButtonLink>
        </Row>
      </Stack>
    ),
  },
  {
    id: 'fields',
    title: 'Campos',
    description:
      'Rótulo, unidade, ajuda e erro ligados ao controle. Borda dos campos em border-strong (3:1); erro em texto, nunca só pela cor.',
    render: (theme) => <FieldsSpecimen theme={theme} />,
  },
  {
    id: 'marks',
    title: 'Chips e marcas de estado',
    description:
      'Chip neutro e selecionado. Marcas de estado anormal sempre com texto: FORÇADO, FALHA, PAUSADA, EXCEÇÃO.',
    render: () => (
      <Stack>
        <Row>
          <Chip>padrão</Chip>
          <Chip selected icon={ChartLine}>
            aberta
          </Chip>
        </Row>
        <Row>
          <Mark kind="forced">FORÇADO</Mark>
          <Mark kind="fault">FALHA</Mark>
          <Mark kind="paused">PAUSADA</Mark>
          <Mark kind="exception">EXCEÇÃO</Mark>
        </Row>
      </Stack>
    ),
  },
  {
    id: 'notices',
    title: 'Avisos',
    description:
      'Informação (borda fina), atenção (borda forte, sem cor de alarme), forçado e falha. Aviso temporário para confirmar o que já aconteceu.',
    render: () => (
      <Stack>
        <Notice tone="info" live="none" title="Novos cenários entram como pacotes de arquivos">
          Modelo 3D e descrição, sem mudar o site.
        </Notice>
        <Notice
          live="none"
          icon={Pause}
          title="Planta pausada"
          actions={<Button size="sm">Retomar</Button>}
        >
          O mestre continua rodando e lendo os registradores; o tempo simulado parou.
        </Notice>
        <Notice tone="forced" live="none" title="Valores forçados">
          LT-101 forçado em 0,300 m. O mestre lê este valor no lugar da medição.
        </Notice>
        <Notice tone="fault" live="none" title="FALHA de instrumento · LT-101">
          Sensor aberto: corrente em 3,6 mA (NAMUR NE43).
        </Notice>
        <ToastSpecimen />
      </Stack>
    ),
  },
  {
    id: 'table',
    title: 'Painel e tabela',
    description:
      'Painel com título e ações; tabela com números à direita em mono, grupo, escrita recente e valor forçado.',
    render: () => (
      <Panel title="Holding registers" actions={<Button size="sm">Notação clássica</Button>}>
        <Table caption="Holding registers da caldeira" captionHidden>
          <thead>
            <tr>
              <th scope="col">Endereço</th>
              <th scope="col">Sinal</th>
              <th scope="col" className="ui-table__num">
                Bruto
              </th>
              <th scope="col" className="ui-table__num">
                Engenharia
              </th>
              <th scope="col">Última escrita</th>
            </tr>
          </thead>
          <tbody>
            <tr className="ui-table__group">
              <td colSpan={5}>Comandos do mestre</td>
            </tr>
            <tr className="ui-table__row--recent">
              <td className="ui-table__mono">40001</td>
              <td>FV-101 comando</td>
              <td className="ui-table__num">22 753</td>
              <td className="ui-table__num">82,3 %</td>
              <td>192.168.0.20 · agora</td>
            </tr>
            <tr>
              <td className="ui-table__mono">40002</td>
              <td>FV-102 comando</td>
              <td className="ui-table__num">13 824</td>
              <td className="ui-table__num">50,0 %</td>
              <td>192.168.0.20 · há 2 s</td>
            </tr>
            <tr className="ui-table__row--forced">
              <td className="ui-table__mono">30001</td>
              <td>
                LT-101 <Mark kind="forced">FORÇADO</Mark>
              </td>
              <td className="ui-table__num">8 294</td>
              <td className="ui-table__num">0,300 m</td>
              <td>—</td>
            </tr>
          </tbody>
        </Table>
      </Panel>
    ),
  },
  {
    id: 'menus',
    title: 'Menus, popover e diálogos',
    description:
      'Menu com setas, Home, End e Esc; popover não modal (menu de nova aba); diálogo modal nativo e confirmação que começa em Cancelar.',
    render: () => <MenusSpecimen />,
  },
  {
    id: 'tabstrip',
    title: 'Barra de abas da planta',
    description:
      'D49: ⌂, nome da planta, Processo fixa, abas que fecham e se movem (arrastar, menu da aba, Alt+Shift+setas) e o + de nova aba.',
    render: () => <TabStripSpecimen />,
  },
];

const sections: SectionSpec[] = [...uiSections, ...processSections];

function FieldsSpecimen({ theme }: { theme: ThemeName }) {
  const [watchdog, setWatchdog] = useState(true);
  const [format, setFormat] = useState<'counts27648' | 'float32'>('counts27648');
  const [view, setView] = useState<'2d' | '3d'>('2d');
  return (
    <div className="catalog__grid">
      <Field label="Unit ID" hint="De 1 a 255. Padrão 1.">
        <Input mono inputMode="numeric" defaultValue="1" />
      </Field>
      <Field label="Tempo limite" suffix="s" error="Use um valor de 0,5 a 60 s.">
        <Input mono defaultValue="120" />
      </Field>
      <Field label="Ordem das palavras">
        <Select defaultValue="high">
          <option value="high">Normal (palavra alta primeiro)</option>
          <option value="low">Invertida (word swap)</option>
        </Select>
      </Field>
      <Field label="Endereço do servidor" hint="Só leitura.">
        <Input mono disabled defaultValue="200.18.4.10" />
      </Field>
      <Stack>
        <Checkbox label="Bloco de diagnóstico em unidades de engenharia" defaultChecked />
        <Checkbox label="Opção desabilitada" disabled />
        <Switch
          checked={watchdog}
          onChange={setWatchdog}
          label="Watchdog"
          onText="ligado"
          offText="desligado"
        />
        <SegmentedControl
          label="Vista do processo"
          value={view}
          onChange={setView}
          options={[
            { value: '2d', label: '2D' },
            { value: '3d', label: '3D' },
          ]}
        />
      </Stack>
      <ChoiceGroup
        legend="Formato analógico"
        name={`format-${theme}`}
        value={format}
        onChange={setFormat}
        choices={[
          {
            value: 'counts27648',
            label: '0–27648 (padrão)',
            description: 'Igual ao cartão analógico Siemens.',
          },
          {
            value: 'float32',
            label: 'float32',
            description: 'Unidades de engenharia, 2 registradores por sinal.',
          },
        ]}
      />
    </div>
  );
}

function ToastSpecimen() {
  const toast = useToast();
  return (
    <Row>
      <Button onClick={() => toast.show('Formato analógico aplicado')}>
        Mostrar aviso temporário
      </Button>
      <span className="ui-toast">Formato analógico aplicado</span>
    </Row>
  );
}

const exportItems: MenuEntry[] = [
  { id: 'csv', label: 'Ensaio', hint: 'CSV', icon: Download },
  { id: 'map-csv', label: 'Mapa de I/O', hint: 'CSV', icon: FileText },
  { id: 'map-pdf', label: 'Mapa de I/O', hint: 'PDF', icon: FileText },
  'separator',
  { id: 'disabled', label: 'Gravação anterior', disabled: true },
];

/** Itens de escolha única (menuitemradio), como o tema no menu da planta (T24). */
const themeItems: MenuEntry[] = [
  { id: 'auto', label: 'Tema: automático', icon: Check, checked: true },
  { id: 'light', label: 'Tema: claro', checked: false },
  { id: 'dark', label: 'Tema: escuro', checked: false },
];

function MenusSpecimen() {
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [popover, setPopover] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  return (
    <Stack>
      <Row>
        <MenuButton items={exportItems} icon={Download}>
          Exportar
        </MenuButton>
        <span ref={anchor} className="ui-popover-anchor">
          <Button icon={Plus} aria-expanded={popover} onClick={() => setPopover((v) => !v)}>
            Abrir popover
          </Button>
          <Popover
            open={popover}
            onClose={() => setPopover(false)}
            label="Abrir em nova aba"
            anchorRef={anchor}
            className="catalog__popover"
          >
            <Field label="Buscar ferramenta ou instrumento">
              <Input placeholder="formato, monitor, LT-101…" />
            </Field>
          </Popover>
        </span>
        <Button onClick={() => setDialog(true)}>Abrir diálogo</Button>
        <Button onClick={() => setConfirm(true)}>Abrir confirmação</Button>
      </Row>
      <Row>
        <div className="catalog__static-menu ui-popover">
          <Menu
            label="Exportar (aberto)"
            items={exportItems}
            onClose={() => {}}
            autoFocus={false}
          />
        </div>
        <div className="catalog__static-menu ui-popover">
          <Menu label="Tema (aberto)" items={themeItems} onClose={() => {}} autoFocus={false} />
        </div>
      </Row>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Aceitar conexão de 200.18.4.42?"
        footer={
          <>
            <Button onClick={() => setDialog(false)}>Recusar</Button>
            <Button variant="primary" onClick={() => setDialog(false)}>
              Aceitar
            </Button>
          </>
        }
      >
        Um mestre Modbus quer conectar na porta 15003. Sem resposta em 60 s, a conexão é fechada.
      </Dialog>
      <ConfirmDialog
        open={confirm}
        title="Reiniciar a planta?"
        confirmLabel="Reiniciar"
        onConfirm={() => setConfirm(false)}
        onCancel={() => setConfirm(false)}
      >
        A planta volta ao estado inicial; o mestre continua conectado e os comandos dele valem no
        primeiro passo.
      </ConfirmDialog>
    </Stack>
  );
}

const initialTabs: StripTab[] = [
  { id: 'process', label: 'Processo', href: '#tabstrip', pinned: true },
  { id: 'trends', label: 'Gráficos', href: '#tabstrip', icon: ChartLine },
  { id: 'connection', label: 'Conexão', href: '#tabstrip' },
  { id: 'monitor', label: 'Monitor', href: '#tabstrip' },
];

function TabStripSpecimen() {
  const [tabs, setTabs] = useState(initialTabs);
  const [active, setActive] = useState('connection');
  return (
    <TabStrip
      label="Abas da planta"
      tabs={tabs}
      activeId={active}
      onSelect={setActive}
      onClose={(id) => setTabs((list) => list.filter((tab) => tab.id !== id))}
      onMove={(id, to) => setTabs((list) => moveTab(list, id, to))}
      leading={
        <>
          <Button icon={House} iconOnly variant="ghost" size="sm">
            Sair da planta para o início
          </Button>
          <Button variant="ghost" size="sm">
            Caldeira (temporária)
          </Button>
        </>
      }
      trailing={
        <Button icon={Plus} iconOnly variant="ghost" className="ui-tabstrip__add">
          Abrir nova aba
        </Button>
      }
    />
  );
}
