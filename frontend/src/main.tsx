import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { configureAuth } from './auth';
import { readConfig } from './config';
import './styles.css';
const root = createRoot(document.getElementById('root')!);
try { const config = readConfig(); configureAuth(config); root.render(<StrictMode><App config={config} /></StrictMode>); } catch (error) { root.render(<main><h1>Configuration required</h1><p role="alert">{error instanceof Error ? error.message : 'The application configuration could not be loaded.'}</p></main>); }
