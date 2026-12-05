import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { preloadPublicPage } from './router.jsx';
import './styles/base.css';
import AppProviders from './AppProviders.jsx';
import { recoverChunkLoad } from './utils/chunkRecovery.js';
import { pathLanguage } from './localization/paths.js';
import { unpackCatalogPageData } from './ssr/catalogWireData.js';

window.addEventListener('vite:preloadError', event => {
  if (recoverChunkLoad(event.payload)) event.preventDefault();
});

async function start() {
  const root = document.getElementById('root');
  const dataElement = document.getElementById('daja-page-data');
  const pageData = dataElement ? unpackCatalogPageData(JSON.parse(dataElement.textContent)) : null;
  if (pageData?.catalogPage && dataElement.dataset.validatedListing) {
    pageData.catalogPage._catalogCache = JSON.parse(dataElement.dataset.validatedListing);
  }
  const pathname = window.location.pathname;
  const language = pathLanguage(pathname);
  const hydrate = Boolean(pageData && root.hasChildNodes());
  const [, routePages] = await Promise.all([
    language === 'en' ? import('./localization/translate.js') : undefined,
    hydrate && !pageData.errorStatus ? preloadPublicPage(pathname) : undefined,
  ]);
  const app = (
    <React.StrictMode>
      <BrowserRouter basename={language === 'en' ? '/en' : '/'}>
        <AppProviders pageData={pageData} language={language}><App routePages={routePages} /></AppProviders>
      </BrowserRouter>
    </React.StrictMode>
  );
  if (hydrate) hydrateRoot(root, app);
  else createRoot(root).render(app);
}

void start().catch(error => {
  if (!recoverChunkLoad(error)) throw error;
});
