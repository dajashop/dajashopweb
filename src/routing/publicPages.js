
import { catalogLanding } from '../data/catalogLandings.js';
import { stripLanguagePrefix } from '../localization/paths.js';

export const publicPageFiles = {
  Home: './pages/Home.jsx',
  SearchResults: './pages/SearchResults.jsx',
  Catalog: './pages/Catalog.jsx',
  OtherCatalog: './pages/OtherCatalog.jsx',
  Collections: './pages/Collections.jsx',
  Product: './pages/Products.jsx',
  About: './pages/About.jsx',
  FAQ: './pages/FAQ.jsx',
  Contact: './pages/Contact.jsx',
  Usluge: './pages/Usluge.jsx',
  ServiceDetail: './pages/ServiceDetail.jsx',
  Engraving: './pages/Engraving.jsx',
  LegalDocument: './pages/LegalDocument.jsx',
};

const directPages = {
  '/search': 'SearchResults', '/': 'Home', '/catalog': 'Catalog', '/muski-satovi': 'Catalog', '/zenski-satovi': 'Catalog',
  '/baterije': 'Catalog', '/naocare': 'Catalog', '/daljinski': 'Catalog',
  '/ostalo': 'OtherCatalog', '/kolekcije-satova': 'Collections', '/about': 'About',
  '/faq': 'FAQ', '/contact': 'Contact', '/usluge': 'Usluge', '/graviranje': 'Engraving',
  '/privacy': 'LegalDocument', '/cookies': 'LegalDocument', '/terms': 'LegalDocument', '/withdrawal': 'LegalDocument',
};

export function publicPageName(pathname) {
  const path = stripLanguagePrefix(pathname).replace(/\/+$/, '') || '/';
  if (Object.hasOwn(directPages, path)) return directPages[path];
  if (catalogLanding(path) || /^\/brend\/[^/]+$/.test(path)) return 'Catalog';
  if (/^\/product\/[^/]+$/.test(path)) return 'Product';
  if (/^\/magazin\/(?:brendovi|clanci)\/[^/]+$/.test(path)) return 'Collections';
  if (/^\/usluge\/[^/]+$/.test(path)) return 'ServiceDetail';
  return undefined;
}
