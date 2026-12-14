import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { autoSnapshot, loadStarterDataOnce, storageIssues } from './core/store';

if (import.meta.env.DEV) {
  try { const m = await import('../sample-data/ram-foods-sample-backup.json'); loadStarterDataOnce(m.default as any); } catch { /* optional */ }
}
try { autoSnapshot(); } catch { /* non-critical */ }
if (storageIssues.length) console.warn(storageIssues.join('\n'));
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><HashRouter><App /></HashRouter></React.StrictMode>);
