import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource-variable/archivo';
import '@fontsource-variable/doto/wght.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/space-mono/latin-400.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/op1/workstation.css';
import './styles/flat.css';
import './styles/workbench.css';
import './styles/matte-shell.css';
import './styles/workstation-lighting.css';
import './styles/workstation-3d.css';
import './styles/workstation-print.css';
import './styles/nothing-dark.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
