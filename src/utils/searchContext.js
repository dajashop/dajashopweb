import { stripLanguagePrefix } from '../localization/paths.js';

export const SEARCH_INPUT_DELAY_MS = 300;

const departments = new Set(['satovi', 'naocare', 'baterije', 'daljinski']);

export function preferredSearchDepartment({ pathname, search }) {
  const path = stripLanguagePrefix(pathname).replace(/\/+$/, '');
  if (path === '/search') {
    const params = new URLSearchParams(search);
    const department = params.get('department') || params.get('preferDepartment');
    return departments.has(department) ? department : undefined;
  }
  const department = path.slice(1);
  return departments.has(department) ? department : undefined;
}

export function searchResultsHref(query, literal, preferDepartment) {
  const params = new URLSearchParams({ q: query.trim() });
  if (literal) params.set('literal', 'yes');
  if (preferDepartment) params.set('preferDepartment', preferDepartment);
  return '/search?' + params.toString();
}
