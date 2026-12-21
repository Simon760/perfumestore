import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { watchDropLinks } from './data/drop';
import './styles.css';

// Un lien d'import est lu, puis retiré de l'adresse, avant le premier affichage.
watchDropLinks();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
