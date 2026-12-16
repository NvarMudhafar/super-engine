import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Light or dark before the first paint, so a chosen theme never flashes the other.
import './lib/theme.ts';
// Date fields close their calendar once a day is picked.
import './lib/datefields.ts';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
