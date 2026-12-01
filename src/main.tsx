import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

// Keeps the installed app up to date: a new version takes over as soon as it has downloaded.
registerSW({ immediate: true });

const container = document.getElementById('root');
if (!container) {
  throw new Error('Renewly could not start: the #root element is missing from index.html');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
