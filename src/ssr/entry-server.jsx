import '../localization/translate.js';
import React from 'react';
import { renderToString } from 'react-dom/server.browser';
import { StaticRouter } from 'react-router-dom';
import App from '../App.jsx';
import AppProviders from '../AppProviders.jsx';
import { normalizeProduct } from '../services/dajaPlatform.js';
import { pathLanguage } from '../localization/paths.js';
import { packCatalogPageData } from './catalogWireData.js';
import { publicPageName } from '../routing/publicPages.js';
import serverRoutePages from './serverRoutePages.js';

/* global __DAJA_PUBLIC_PAGE_ASSETS__ */

export function renderPage(location, snapshot, siteUrl) {
  const pathname = typeof location === 'string' ? location.split(/[?#]/)[0] : location.pathname;
  const language = pathLanguage(pathname);
  const data = {
    ...snapshot, siteUrl, language,
    catalogPage: snapshot.catalogPage ? { ...snapshot.catalogPage, items: snapshot.catalogPage.items.map(normalizeProduct) } : null,
    homeProducts: snapshot.homeProducts ? { ...snapshot.homeProducts, items: snapshot.homeProducts.items.map(normalizeProduct) } : null,
    engravingProducts: snapshot.engravingProducts ? { ...snapshot.engravingProducts, items: snapshot.engravingProducts.items.map(normalizeProduct) } : null,
    catalog: snapshot.catalog?.map(normalizeProduct) ?? null,
    product: snapshot.product ? normalizeProduct(snapshot.product) : null,
    relatedVariants: (snapshot.relatedVariants || []).map(normalizeProduct),
    relatedProducts: (snapshot.relatedProducts || []).map(normalizeProduct),
  };
  // React 19/Helmet 3 hoists metadata only when SSR renders a document.
  // Rendering App as a fragment puts those tags in the root's body markup
  // and no longer populates the legacy Helmet context.
  const documentHtml = renderToString(
    <html lang={language}>
      <head />
      <body>
        <React.StrictMode><StaticRouter basename={language === 'en' ? '/en' : '/'} location={location}>
          <AppProviders pageData={data} language={language}><App routePages={serverRoutePages} /></AppProviders>
        </StaticRouter></React.StrictMode>
      </body>
    </html>,
  );
  const head = documentHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  const body = documentHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
  if (head === undefined || body === undefined) {
    throw new Error('SSR did not render a complete HTML document.');
  }
  return { body, head, data, pageName: snapshot.errorStatus ? undefined : publicPageName(pathname) };
}

export function renderDocument(template, rendered) {
  const serialized = JSON.stringify(packCatalogPageData(rendered.data))
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const routeAssets = typeof __DAJA_PUBLIC_PAGE_ASSETS__ === 'undefined' ? undefined : __DAJA_PUBLIC_PAGE_ASSETS__[rendered.pageName];
  // Keep favicon, viewport, built CSS/module links and CSP in the template
  // head; replace its default SEO tags with React's page-specific metadata.
  return template
    .replace(/<html\b[^>]*>/i, tag => tag.replace(/\s+lang=["'][^"']*["']/i, '').replace(/>$/, ` lang="${rendered.data.language}">`))
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, templateHead => templateHead
      .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
      .replace(/<meta\b[^>]*(?:name=["'](?:description|keywords|robots|twitter:[^"']+)["']|property=["']og:[^"']+["'])[^>]*>/gi, '')
      .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
      .replace(/<link\b[^>]*rel=["']alternate["'][^>]*>/gi, '')
      .replace(/<\/head>/i, () => {
        const styles = (routeAssets?.css ?? []).filter(file => !templateHead.includes(`href="/${file}"`))
          .map(file => `<link rel="stylesheet" crossorigin href="/${file}">`).join('');
        const scripts = (routeAssets?.js ?? []).filter(file => !templateHead.includes(`href="/${file}"`) && !templateHead.includes(`src="/${file}"`))
          .map(file => `<link rel="modulepreload" crossorigin href="/${file}">`).join('');
        return `${styles}${scripts}${rendered.head}</head>`;
      }))
    .replace('<div id="root"></div>', () => `<div id="root">${rendered.body}</div><script id="daja-page-data" type="application/json">${serialized}</script>`);
}
