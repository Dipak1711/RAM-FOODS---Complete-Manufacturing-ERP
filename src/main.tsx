import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { autoSnapshot, loadStarterDataOnce, storageIssues } from './core/store';

// Prepared data loads automatically in development, or in a build made with VITE_LOAD_STARTER_DATA=1.
// A normal production build starts empty (clean for the client).
async function start() {
  if (import.meta.env.DEV || import.meta.env.VITE_LOAD_STARTER_DATA === '1') {
    try { const m = await import('../sample-data/ram-foods-sample-backup.json'); loadStarterDataOnce(m.default as any); } catch { /* optional */ }
  }
  try { autoSnapshot(); } catch { /* non-critical */ }
  if (storageIssues.length) console.warn(storageIssues.join('\n'));
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><HashRouter><App /></HashRouter></React.StrictMode>);
}
void start();
