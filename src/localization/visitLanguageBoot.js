// Inserted in the document head before styles and hydration, with the response nonce.
// The regional preference is supplied by the edge for this document only.
(() => {
  const preferred = document.currentScript.dataset.preferred;
  const url = new URL(window.location.href);
  const english = /^\/en(?:\/|$)/i;
  const current = english.test(url.pathname) ? 'en' : 'sr';
  let target = preferred || current;
  try {
    const store = window.sessionStorage;
    const key = 'daja:visit-language:';
    let id = store.getItem(key + 'tab');
    let copied = false;
    try { copied = Boolean(id && window.opener?.sessionStorage.getItem(key + 'tab') === id); } catch { /* Different origin. */ }
    if (!id || copied) {
      if (copied) for (const field of ['choice','offer','closed-en','closed-sr']) store.removeItem(key + field);
      id = crypto.randomUUID();
      store.setItem(key + 'tab', id);
    }
    const selected = store.getItem(key + 'choice');
    if (selected === 'sr' || selected === 'en') target = selected;
    const internal = document.referrer && new URL(document.referrer).origin === url.origin;
    if (target !== current && !selected && !internal && !store.getItem(key + 'closed-' + current)) {
      store.setItem(key + 'offer',current);
    }
  } catch { /* Regional navigation also works without browser storage. */ }
  const navigate = language => {
    if (language === current) return;
    const destination = new URL(window.location.href);
    const base = destination.pathname.replace(english, '/').replace(/^\/+/, '/');
    destination.pathname = language === 'en' ? (base === '/' ? '/en' : '/en' + base) : base;
    window.location.replace(destination.href);
  };
  navigate(target);
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try {
      const choice = sessionStorage.getItem('daja:visit-language:choice');
      if (choice === 'en' || choice === 'sr') navigate(choice);
    } catch { /* Keep the restored document. */ }
  });
})();
