import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { supabaseConfigured } from './lib/supabase';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {supabaseConfigured ? <App /> : (
      <main className="p-8" role="alert">
        <h1 className="text-xl font-bold">Admin connection unavailable</h1>
        <p>Configure the Supabase URL and publishable key for this deployment.</p>
      </main>
    )}
  </StrictMode>,
);

