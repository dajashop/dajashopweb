import { useId, useState } from 'react';
import { AlarmClock, ArrowDown, Bluetooth, CalendarDays, Check, ChevronDown, Clock3, Droplet, Globe, Lightbulb, List, Shield, Sun, Timer, Watch } from 'lucide-react';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { casioCharacteristics } from '../../utils/casioCharacteristics.js';
import ProductTabs from './ProductTabs.jsx';
import ProductTrust from './ProductTrust.jsx';
import './CasioProductLayout.css';

const icons = {
  sun: Sun, bluetooth: Bluetooth, water: Droplet, light: Lightbulb, shield: Shield,
  globe: Globe, timer: Timer, alarm: AlarmClock, power: Sun, connect: Bluetooth,
  timing: Clock3, calendar: CalendarDays, display: Watch, more: List,
};

export default function CasioProductLayout({ product, gallery, reviews, children, loading }) {
  const { t } = useStorefront();
  const { groups, specs, highlights } = casioCharacteristics(product);
  const id = useId();
  const [selected, setSelected] = useState('features');
  const hasFeatures = groups.length > 0;
  const hasSpecs = specs.length > 0;
  const active = hasFeatures && hasSpecs ? selected : hasFeatures ? 'features' : 'specs';

  return (
    <div className="product product-layout casio-product" aria-hidden={loading || undefined} inert={loading || undefined}>
      <div className="product__gallery-container casio-product__gallery">{gallery}</div>
      <div className="product__info casio-product__purchase">
        {children}
        {highlights.length > 0 && (
          <ul className="casio-highlights" aria-label={t('Istaknute karakteristike')}>
            {highlights.map(([key, label]) => {
              const Icon = icons[key];
              return <li key={key}><Icon size={21} strokeWidth={1.6} aria-hidden="true" /><span>{t(label)}</span></li>;
            })}
          </ul>
        )}
        {(hasFeatures || hasSpecs) && <a className="casio-jump" href={'#' + id}>{t('Pogledaj sve karakteristike')}<ArrowDown size={15} aria-hidden="true" /></a>}
        <ProductTrust />
      </div>
      {(hasFeatures || hasSpecs) && (
        <div id={id} tabIndex={-1} className="casio-characteristics">
          {hasFeatures && hasSpecs && (
            <div className="casio-switch" role="group" aria-label={t('Karakteristike sata')}>
              {[['features', 'Funkcije'], ['specs', 'Specifikacije']].map(([key, label]) => (
                <button key={key} type="button" aria-pressed={active === key} aria-controls={id + key} onClick={() => setSelected(key)}>{t(label)}</button>
              ))}
            </div>
          )}
          {hasFeatures && (
            <section id={id + 'features'} className="casio-functions" data-active={active === 'features'}>
              <h2>{t('Funkcije i tehnologije')}</h2>
              {groups.map(({ id: groupId, title, entries }, index) => {
                const Icon = icons[groupId];
                return (
                  <details key={groupId} className="casio-function-group" open={index === 0}>
                    <summary><Icon size={21} strokeWidth={1.6} aria-hidden="true" /><h3>{t(title)}</h3><ChevronDown className="casio-chevron" size={17} aria-hidden="true" /></summary>
                    <ul>{entries.map(({ title: name, subtitle }, i) => (
                      <li key={name + i}>
                        {subtitle ? <><strong>{t(name)}</strong><p>{t(subtitle)}</p></> : <span className="casio-function-flag"><Check size={15} aria-hidden="true" />{t(name)}</span>}
                      </li>
                    ))}</ul>
                  </details>
                );
              })}
            </section>
          )}
          {hasSpecs && (
            <section id={id + 'specs'} className="casio-specs" data-active={active === 'specs'}>
              <h2>{t('Tehničke specifikacije')}</h2>
              {specs.map(group => (
                <div className="casio-spec-group" key={group.id}>
                  <h3>{t(group.title)}</h3>
                  <dl>{group.entries.map(({ key, label, value, note }) => (
                    <div key={key}>
                      <dt>{t(label)}</dt>
                      <dd>{note ? (
                        <details><summary>{t(value)} <ChevronDown size={13} aria-hidden="true" /></summary><p>{t(note)}</p></details>
                      ) : t(value)}</dd>
                    </div>
                  ))}</dl>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
      <div className="casio-product__tabs"><ProductTabs product={product} reviews={reviews} hideSpecs /></div>
    </div>
  );
}
