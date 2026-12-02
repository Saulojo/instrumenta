import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/design/fonts';
import '../src/design/tokens.css';
import '../src/design/base.css';
import '../src/design/components.css';
import '../src/design/process.css';
import '../src/design/motion.css';
import './catalog.css';
import { initI18n } from '../src/locales';
import { Catalog } from './Catalog';

await initI18n();

const container = document.getElementById('root');
if (!container) {
  throw new Error('Elemento #root não encontrado em catalog.html');
}

createRoot(container).render(
  <StrictMode>
    <Catalog />
  </StrictMode>,
);
