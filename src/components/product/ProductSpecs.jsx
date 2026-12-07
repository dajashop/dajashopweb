import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React from 'react';
import { ArrowRight, Clock3, Glasses, Info, Palette, Ruler, Settings2, ShieldCheck, Watch } from 'lucide-react';
import { productSpecGroups } from '../../utils/productSpecGroups.js';
import useWatchSpecLayout from '../../hooks/useWatchSpecLayout.js';
import './ProductSpecs.css';

const FUNCTION_PREVIEW_LIMIT = 6;

const groupIcons = {
  general: Info, mechanism: Settings2, design: Palette, case: ShieldCheck,
  strap: Watch, functions: Clock3, frame: Glasses, lenses: ShieldCheck, dimensions: Ruler,
  compatibility: Settings2, controls: Clock3, power: Settings2, electrical: Settings2, charging: ShieldCheck,
};

function SpecGroupCard({ group, index, onShowFunction }) {
  const { t: translateText } = useStorefront();
  const Icon = groupIcons[group.id] || Info;
  const isFunctionPreview = group.id === 'functions' && Boolean(onShowFunction);
  const entries = isFunctionPreview ? group.entries.slice(0, FUNCTION_PREVIEW_LIMIT) : group.entries;
  return (
    <section data-spec-group={group.id} className="product-specifications__group" style={{ order: index }}>
      <h3 className="product-specifications__title"><Icon size={18} strokeWidth={1.6} aria-hidden="true" />{translateText(group.title)}</h3>
      <dl className="product-specifications__list">
        {entries.map(({ key, label, value, note, functionIndex }) => <div className="product-specifications__row" key={key}>
          <dt>
            {translateText(label)}
            {isFunctionPreview && value !== 'Da' && <small className="product-specifications__note">{translateText(value)}</small>}
          </dt>
          <dd>
            {functionIndex != null && onShowFunction ? (
              <button type="button" className="product-specifications__function" onClick={() => onShowFunction(functionIndex)}
                aria-label={translateText('Pogledaj više o funkciji {name}', { name: translateText(label) })}>
                {translateText('Pogledaj više')} <ArrowRight size={12} strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : translateText(value)}
            {note && <small className="product-specifications__note">{translateText(note)}</small>}
          </dd>
        </div>)}
      </dl>
      {entries.length < group.entries.length && (
        <button type="button" className="product-specifications__function product-specifications__all-functions" onClick={() => onShowFunction()}>
          {translateText('Pogledaj sve')} <ArrowRight size={13} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

export default function ProductSpecs({ product, embedded = false, groups = productSpecGroups(product), onShowFunction }) {
  const { t: translateText } = useStorefront();
  const department = product?.department?.slug || product?.department;
  const watch = !department || department === 'satovi';
  const gridRef = useWatchSpecLayout(watch ? groups.map(group => group.id).join(' ') : '');

  if (!groups.length) return embedded ? <p className="empty-text">{translateText("Nema specifikacija.")}</p> : null;
  const cards = groups.map((group, index) => <SpecGroupCard key={group.id} group={group} index={index} onShowFunction={onShowFunction} />);

  return (
    <section className={`product-specifications${embedded ? ' product-specifications--embedded' : ''}`} aria-label={translateText("Specifikacije proizvoda")}>
      <h2 className={embedded ? 'sr-only' : 'product-specifications__heading'}>{translateText("Specifikacije")}</h2>
      <div className="product-specifications__grid" data-watch-specs={watch ? '' : undefined} ref={gridRef}>
        {watch ? cards : [0, 1].slice(0, cards.length).map(column => (
          <div className="product-specifications__column" key={column}>
            {cards.filter((_, index) => index % 2 === column)}
          </div>
        ))}
      </div>
    </section>
  );
}
