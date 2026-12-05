// Point d'entrée de l'application
// Ce fichier initialise le rendu React dans la div #root, active StrictMode,
// installe le garde-fou d'erreurs, le rechargement après une mise en ligne et
// enregistre le service worker (application installable / interface hors ligne)
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerServiceWorker } from './registerServiceWorker';
import { AppErrorBoundary } from './AppErrorBoundary';
import { installStaleBuildReload } from './staleBuild';
import { applyTheme, readStoredTheme } from '../features/settings/theme';

// Thème mémorisé sur l'appareil (et suivi du réglage système)
applyTheme(readStoredTheme(), { persist: false });

// Page restée ouverte pendant une mise en ligne : un écran de l'ancienne version
// introuvable recharge la page une fois au lieu d'afficher une erreur (audit B-03)
installStaleBuildReload();

// Création de la racine et rendu du composant principal
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);

registerServiceWorker();
