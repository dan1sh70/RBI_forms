import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import './pwa/installPrompt';
import App from './App.jsx';

document.documentElement.classList.remove('app-starting');
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
