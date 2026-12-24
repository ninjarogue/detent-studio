import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DetentProvider } from './core/store';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DetentProvider>
      <App />
    </DetentProvider>
  </React.StrictMode>
);
