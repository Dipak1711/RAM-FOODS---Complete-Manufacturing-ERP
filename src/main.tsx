import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { autoSnapshot, needsSampleCleanup, removeSampleRecords, storageIssues } from './core/store';

// The app starts with real (empty) data: only the dropdown lists (categories, products, godowns, units, payment modes...).
// Browsers that received the old sample (demo) records have them removed once.
async function start() {
  try { if (needsSampleCleanup()) removeSampleRecords(); } catch { /* non-critical */ }
  try { autoSnapshot(); } catch { /* non-critical */ }
  if (storageIssues.length) console.warn(storageIssues.join('\n'));
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><HashRouter><App /></HashRouter></React.StrictMode>);
}
void start();
