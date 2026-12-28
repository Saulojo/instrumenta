import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './design/fonts';
import './design/tokens.css';
import './design/base.css';
import './design/components.css';
import './design/process.css';
import './design/motion.css';
import './ui/site.css';
import './ui/about/about.css';
import './ui/account/account.css';
import './ui/share/share.css';
import './ui/plant/plant.css';
import './ui/docs/docs.css';
import { applyTheme } from './design/theme';
import { initI18n } from './locales';
import { migrateLegacyStorage } from './storageMigration';
import { App } from './ui/App';

migrateLegacyStorage();
applyTheme();
await initI18n();

const container = document.getElementById('root');
if (!container) {
  throw new Error('Elemento #root não encontrado em index.html');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
