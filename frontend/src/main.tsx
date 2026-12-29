import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { registerSW } from 'virtual:pwa-register';
import { router } from './app/router';
import { loadChunk } from './app/lazy';
import { queryClient } from './app/query-client';
import { Language } from './i18n/Language';
import { loadMessages, resolveLanguage } from './i18n';
import { ME_KEY } from './hooks/useMe';
import type { Me } from './lib/types';
import { FeedbackProvider } from './components/Feedback';
import { startAppearance } from './lib/appearance';
import { startSky } from './lib/sky';
import { followTouch } from './lib/touch';
import './index.css';

startAppearance();
startSky();
followTouch();

// New versions are installed in the background; the app offers a reload instead of switching mid-entry
const updateServiceWorker = registerSW({
  onNeedRefresh: () => window.dispatchEvent(new Event('app:update-available')),
});
window.addEventListener('app:apply-update', () => void updateServiceWorker(true));

function render() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <Language>
          <FeedbackProvider>
            <RouterProvider router={router} />
          </FeedbackProvider>
        </Language>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}

// The texts of the language the app starts in (the browser's until the account is known)
const language = resolveLanguage(queryClient.getQueryData<Me>(ME_KEY)?.locale);
// The shortcuts at the icon are part of the manifest, and that has one language (vite.config.ts)
if (language === 'de') document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/manifest.de.webmanifest');
// (after an update the old chunk may be gone: loadChunk reloads once to get the new one)
void loadChunk(() => loadMessages(language)).then(render);
