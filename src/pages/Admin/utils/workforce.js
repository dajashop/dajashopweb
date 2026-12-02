export const rsd = (minor) =>
  `${(Number(minor || 0) / 100).toLocaleString('sr-RS')} RSD`;

export const qualityFields = [
  ['name', 'Naziv'], ['price', 'Cena'], ['barcode', 'GTIN proizvoda'], ['description', 'Opis'],
  ['department', 'Odeljenje'], ['brand', 'Brend'], ['category', 'Kategorija'], ['gender', 'Pol'],
  ['location', 'Glavna lokacija'], ['quantity', 'Količina'], ['features', 'Istaknute kartice'],
  ['specs', 'Specifikacije'], ['images', 'Slike'],
];
export function qualityKey(check) {
  const label = check.label?.replace(/\s*\(.*\)$/, '').trim();
  return check.key || qualityFields.find(([,name]) => name === label)?.[0];
}
export const waitingRanges = [
  ['under1', 'Do 1 dana'], ['1to3', '1–3 dana'], ['3to7', '3–7 dana'], ['over7', '7 dana i više'], ['unknown', 'Bez datuma vraćanja'],
];
