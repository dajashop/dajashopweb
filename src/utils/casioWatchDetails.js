import { EDIFICE_ECB_2300D_2AEF_ID, visibleProductFeatures } from './catalogPresentation.js';
import { productSpecGroups } from './productSpecGroups.js';

const fold = value => String(value || '').trim().toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'dj').replace(/[_/-]+/g, ' ');

// Match the short catalog labels to the longer titles used on watch cards.
const standardFunctions = {
  datum: [/\b(datum|date|kalendar|calendar)\b/, 'Prikazuje datum na satu.'],
  dan_u_nedelji: [/dan u nedelji|day of (the )?week/, 'Prikazuje dan u nedelji.'],
  hronograf: [/hronograf|chronograph/, 'Omogućava merenje proteklog vremena.'],
  stoperica: [/stoperic|stopwatch/, 'Meri vreme od pokretanja do zaustavljanja štoperice.'],
  alarm: [/alarm/, 'Alarm se oglašava u podešeno vreme.'],
  tajmer: [/tajmer|\btimer\b|countdown timer/, 'Odbrojava vreme od zadatog trajanja do nule.'],
  svetsko_vreme: [/svetsko vreme|world time/, 'Prikazuje vreme u drugim vremenskim zonama.'],
  dvojno_vreme: [/dvojno vreme|dual time/, 'Omogućava praćenje druge vremenske zone.'],
  '12_24_casovni_format': [/\b12\s+(?:ili\s+|or\s+)?24\b/, 'Omogućava izbor između 12-časovnog i 24-časovnog prikaza.'],
  satni_zvucni_signal: [/satni (zvucni )?signal|hourly (time )?signal/, 'Sat može da se oglasi na svaki pun sat.'],
  osvetljenje_displeja: [/illuminator|osvetljen|backlight/, 'Osvetljava prikaz radi lakšeg očitavanja u mraku.'],
};

const otherFunctions = [
  /solar|bluetooth|smartphone|telefon|gps|radio.control|multiband|multi band/,
  /uskladjivanje vremena|belezenje vremena|time (adjustment|and place)|power sav|stednj|usteda energije/,
  /odbrojavanj|countdown|pomeranje kazaljki|hand shift|neobrite|zvuk.{0,8}tastera|button tone|mute/,
  /senzor|sensor|kompas|compass|baromet|altimet|visinomer|termomet|pedomet|korak|step count|tide|plima|mesecev|moon phase/,
  /memorij|lap memory|vibracij|vibration|tachymeter|tahimet|kalkulator|calculator|podsetnik|reminder/,
];

const isFunctionTitle = title => Object.values(standardFunctions).some(([pattern]) => pattern.test(title))
  || otherFunctions.some(pattern => pattern.test(title));

const technicalCardTitles = {
  staklo: /\b(staklo|glass|crystal)\b/,
  vodootpornost: /vodootpor|water resist/,
  materijal_kucista: /kuciste od|case material/,
  materijal_narukvice: /narukvica od|band material/,
  kopca: /kopca|clasp|buckle/,
};

export function casioWatchDetails(product) {
  const department = product.department?.slug || product.department;
  const brand = product.brand?.name || product.brand_name || product.brand;
  const isCasio = /^casio\b/i.test(String(brand || '').trim()) || product.id === EDIFICE_ECB_2300D_2AEF_ID;
  if (!isCasio || (department && department !== 'satovi')) return null;

  const groups = productSpecGroups(product);
  const functionGroup = groups.find(group => group.id === 'functions') || { id: 'functions', title: 'Funkcije', entries: [] };
  const other = groups.find(group => group.id === 'other') || { id: 'other', title: 'Ostali detalji', entries: [] };
  const functions = [];

  const customFunctions = other.entries.filter(entry => isFunctionTitle(fold(entry.label)));
  functionGroup.entries.push(...customFunctions);
  other.entries = other.entries.filter(entry => !customFunctions.includes(entry));
  const technicalEntries = groups.filter(group => group.id !== 'functions').flatMap(group => group.entries);
  for (const card of visibleProductFeatures(product.features)) {
    const title = fold(card.title);
    const subtitle = String(card.subtitle || '').trim();
    if (isFunctionTitle(title)) {
      if (/^(ne|no|false)$/i.test(subtitle)) continue;
      const summary = subtitle && !/^(da|yes|true)$/i.test(subtitle)
        ? subtitle : Object.values(standardFunctions).find(([pattern]) => pattern.test(title))?.[1];
      functions.push({ title: card.title, subtitle: summary });
      continue;
    }
    const entry = technicalEntries.find(item => fold(item.label) === title || technicalCardTitles[item.normalized]?.test(title));
    if (entry) {
      if (subtitle && fold(subtitle) !== fold(entry.value)) entry.note = subtitle;
    } else {
      other.entries.push({ key: 'card-' + other.entries.length, label: card.title, value: subtitle || 'Da' });
    }
  }

  const linked = new Set();
  for (const entry of functionGroup.entries) {
    const standard = standardFunctions[entry.normalized];
    let index = functions.findIndex(card => fold(card.title) === fold(entry.label));
    if (index < 0 && standard) index = functions.findIndex(card => standard[0].test(fold(card.title)));
    if (index < 0 && product.id === EDIFICE_ECB_2300D_2AEF_ID && entry.normalized === 'dvojno_vreme') {
      index = functions.findIndex(card => fold(card.title) === 'svetsko vreme');
    }
    if (index < 0) {
      index = functions.length;
      functions.push({ title: entry.label, subtitle: entry.value === 'Da' ? standard?.[1] : entry.value });
    }
    entry.functionIndex = index;
    linked.add(index);
  }
  functions.forEach((card, index) => {
    if (!linked.has(index)) functionGroup.entries.push({ key: 'function-' + index, label: card.title, value: 'Da', functionIndex: index });
  });

  if (!groups.includes(functionGroup)) groups.splice(groups[0]?.id === 'general' ? 1 : 0, 0, functionGroup);
  if (!groups.includes(other)) groups.push(other);
  return { groups: groups.filter(group => group.entries.length), functions };
}
