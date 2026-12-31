import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import './styles.css';
import './stylesExtra.css';
import { App } from './App';
import { engine } from './audio/engine';

if (import.meta.env.DEV) {
  (window as unknown as { __setkaAudio?: typeof engine }).__setkaAudio = engine;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
