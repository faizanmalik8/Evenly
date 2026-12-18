import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { startAppUpdates } from './lib/appUpdate';
import { reloadForNewVersion } from './lib/staleVersion';
import './styles/index.css';

// Vite fires this when an old page can't load a file removed by a newer deploy: reload once.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

startAppUpdates();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
