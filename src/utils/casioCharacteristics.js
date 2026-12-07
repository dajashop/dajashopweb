import { visibleProductFeatures } from './catalogPresentation.js';
import { productSpecGroups } from './productSpecGroups.js';

const physicalFields = [
  ['case', 'Kućište i otpornost', 'dimenzije_kucista', 'Dimenzije kućišta', /^(dimenzije kucista|case (dimensions|size))\b/],
  ['case', 'Kućište i otpornost', 'vodootpornost', 'Vodootpornost', /^(vodootpornost|vodootporan|water ?resistan|waterproof)/],
  ['case', 'Kućište i otpornost', 'staklo', 'Staklo', /\b(staklo|glass|crystal)\b/],
  ['case', 'Kućište i otpornost', 'materijal_kucista', 'Materijal kućišta', /^(materijal kucista|kuciste od|case material)|\b(resin|steel|carbon|titanium) case\b/],
  ['strap', 'Narukvica', 'kopca', 'Kopča', /\b(kopca|buckle|clasp)\b/],
  ['strap', 'Narukvica', 'obim_zgloba', 'Obim zgloba', /^(obim zgloba|wrist (size|circumference))\b/],
  ['strap', 'Narukvica', 'materijal_narukvice', 'Materijal narukvice', /^(materijal narukvice|narukvica od)|\b(steel|resin|leather|titanium) (band|bracelet|strap)\b/],
];

const sections = [
  ['power', 'Napajanje', /solar|baterij|battery|usteda energije|stednj|power sav/],
  ['connect', 'Povezivanje sa telefonom', /bluetooth|telefon|smartphone|uskladjivanje vremena|belezenje vremena i mesta|time & place|flight log/],
  ['timing', 'Merenje vremena i alarmi', /stoperic|krugov|hronograf|odbrojava|tajmer|alarm|satni (zvucni )?signal|stopwatch|countdown|timer|chronograph/],
  ['calendar', 'Vreme i kalendar', /kalendar|calendar|svetsko vreme|dvojno vreme|world time|dual time|datum|dan u nedelji|format|12.24/],
  ['display', 'Prikaz i rukovanje', /svetl|osvetlj|illuminator|\bled\b|neobri|kazaljk|taster|mute|hand shift/],
  ['more', 'Ostale funkcije', /.*/],
];

// Basic flags can supply a missing function on older products. A detailed card
// already describing the same function takes precedence on the storefront.
const coveredFlags = {
  datum: /kalendar|calendar|datum|\bdate\b/,
  dan_u_nedelji: /dan u nedelji|day of (the )?week/,
  hronograf: /hronograf|chronograph/,
  stoperica: /stoperic|stopwatch/,
  alarm: /alarm/, tajmer: /tajmer|timer/,
  svetsko_vreme: /svetsko vreme|world time/,
  dvojno_vreme: /dvojno vreme|dual time|prikaz(?:om)? lokalnog vremena/,
  '12_24_casovni_format': /12.{0,12}24|24.{0,12}12/,
  satni_zvucni_signal: /satni (zvucni )?signal|hourly (time )?signal/,
  osvetljenje_displeja: /illuminator|osvetljen|backlight/,
};

const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'dj').toLowerCase().trim();

export function casioCharacteristics(product) {
  const rawGroups = productSpecGroups(product);
  const specs = rawGroups.filter(group => group.id !== 'functions')
    .map(group => ({ ...group, entries: group.entries.map(entry => ({ ...entry })) }));
  const functions = [];

  for (const feature of visibleProductFeatures(product.features)) {
    const title = feature.title.trim();
    const subtitle = String(feature.subtitle || '').trim();
    const field = physicalFields.find(([, , , , pattern]) => pattern.test(fold(title)));
    if (!field) {
      functions.push({ title, subtitle });
      continue;
    }
    const [id, groupTitle, key, label] = field;
    let group = specs.find(item => item.id === id);
    if (!group) {
      group = { id, title: groupTitle, entries: [] };
      specs.push(group);
    }
    const existing = specs.flatMap(item => item.entries).find(entry => entry.normalized === key);
    if (existing) {
      if (subtitle && fold(subtitle) !== fold(existing.value)) existing.note = subtitle;
    } else {
      const exactLabel = fold(title) === fold(label);
      group.entries.push({ normalized: key, key, label, value: exactLabel && subtitle ? subtitle : title, note: exactLabel ? '' : subtitle });
    }
  }

  const coveredByCard = (key, feature) => {
    const pattern = coveredFlags[key];
    if (!pattern) return false;
    if (pattern.test(fold(feature.title))) return true;
    return key === 'dvojno_vreme' && /svetsko vreme|world time/.test(fold(feature.title))
      && pattern.test(fold(feature.subtitle));
  };
  for (const item of rawGroups.find(group => group.id === 'functions')?.entries || []) {
    const covered = functions.some(feature => coveredByCard(item.normalized, feature));
    if (!covered || item.value !== 'Da') {
      functions.push({ title: item.label, subtitle: item.value === 'Da' ? '' : item.value });
    }
  }

  const groups = sections.map(([id, title]) => ({ id, title, entries: [] }));
  for (const entry of functions) {
    const index = sections.findIndex(([, , pattern]) => pattern.test(fold(entry.title)));
    groups[index].entries.push(entry);
  }

  const order = ['case', 'mechanism', 'strap', 'design', 'general'];
  const rank = id => order.includes(id) ? order.indexOf(id) : order.length;
  specs.sort((a, b) => rank(a.id) - rank(b.id));
  const caseGroup = specs.find(group => group.id === 'case');
  caseGroup?.entries.sort((a, b) => Number(b.normalized === 'dimenzije_kucista') - Number(a.normalized === 'dimenzije_kucista'));
  const values = Object.fromEntries(specs.flatMap(group => group.entries.map(entry => [entry.normalized, entry.value])));
  const titles = functions.map(item => fold(item.title));
  const has = pattern => titles.some(title => pattern.test(title));
  const water = String(values.vodootpornost || '').match(/(\d+(?:[.,]\d+)?)\s*(?:bar|atm)\b/i);
  const highlights = [
    ['sun', has(/tough solar/) ? 'Tough Solar' : (has(/solar/) || /solar/i.test(values.tip_mehanizma || '')) && 'Solarno punjenje'],
    ['bluetooth', has(/bluetooth/) && 'Bluetooth'],
    ['water', water && water[1] + ' bar'],
    ['light', has(/super illuminator/) && 'Super Illuminator'],
    ['shield', has(/shock resist|otpor(nost|an) na udar/) && 'Otpornost na udarce'],
    ['globe', has(/svetsko vreme|world time/) && 'Svetsko vreme'],
    ['timer', has(/stoperic|stopwatch/) && 'Štoperica'],
    ['alarm', has(/alarm/) && 'Alarm'],
  ].filter(([, label]) => label).slice(0, 4);
  return { groups: groups.filter(group => group.entries.length), specs, highlights };
}
