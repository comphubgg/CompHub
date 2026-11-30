import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AnmeldungRahmen } from './teile/Anmeldung';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Online unter /v2 (vite.config.ts base) - der Router rechnet dann alle Pfade ab /v2. */}
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
      <AnmeldungRahmen>
        <App />
      </AnmeldungRahmen>
    </BrowserRouter>
  </StrictMode>,
);
