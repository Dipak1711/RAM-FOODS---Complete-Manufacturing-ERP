import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { autoSnapshot, loadStarterDataOnce, storageIssues } from './core/store';

// RAM FOODS records are loaded once, the first time the app opens in a browser (dev and production).
// Use Masters & Settings > Backup & Data > Clear All Data to start with an empty system.
async function start() {
  try { const m = await import('../sample-data/ram-foods-sample-backup.json'); loadStarterDataOnce(m.default as any); } catch { /* optional */ }
  try { autoSnapshot(); } catch { /* non-critical */ }
  if (storageIssues.length) console.warn(storageIssues.join('\n'));
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><HashRouter><App /></HashRouter></React.StrictMode>);
}
void start();
