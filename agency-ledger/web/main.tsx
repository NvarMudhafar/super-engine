import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Light or dark before the first paint, so a chosen theme never flashes the other.
import './lib/theme.ts';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
