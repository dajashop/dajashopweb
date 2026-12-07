import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React from 'react';
import { Truck, ShieldCheck, Package, RotateCcw } from 'lucide-react';
import './ProductTabs.css';
import { descriptionHtml } from '../description.js';
import '../rich-description.css';
import ProductSpecs from './ProductSpecs.jsx';
import ProductFeatures from './ProductFeatures.jsx';
import { commerceSeoConfig } from '../../config/seo.js';


export default function ProductTabs({ product, hideSpecs, reviews, functions, selectedTab, setActiveTab, onShowFunctions }) {
  const { t: translateText, money, language } = useStorefront();

  const hasFunctions = Boolean(functions?.length);
  const unavailable = (selectedTab === 'specs' && hideSpecs) || (selectedTab === 'functions' && !hasFunctions);
  const activeTab = unavailable ? 'desc' : selectedTab;
  const translatedDescription = product.attributes?._translations?.[language]?.description;
  const description = typeof translatedDescription === 'string' && translatedDescription.trim() ? translatedDescription : product.description;
  const isDanielKlein = String(product.brand || product.brand_name || '').trim().toLowerCase() === 'daniel klein';

  return (
    <div className="product-tabs-container">
      <div className="tabs-header">
        <button
          className={`tab-btn ${activeTab === 'desc' ? 'active' : ''}`}
          onClick={() => setActiveTab('desc')}
        >{translateText("Opis")}</button>

        {hasFunctions && (
          <button type="button" data-functions-tab aria-pressed={activeTab === 'functions'}
            className={`tab-btn ${activeTab === 'functions' ? 'active' : ''}`}
            onClick={onShowFunctions}
          >{translateText("Funkcije")}</button>
        )}

        {!hideSpecs && (
          <button
            className={`tab-btn ${activeTab === 'specs' ? 'active' : ''}`}
            onClick={() => setActiveTab('specs')}
          >{translateText("Specifikacije")}</button>
        )}

        {/* [NOVO] Tab za Recenzije */}
        <button
          className={`tab-btn ${activeTab === 'reviews' ? 'active' : ''}`}
          onClick={() => setActiveTab('reviews')}
        >{translateText("Recenzije")}</button>

        <button
          className={`tab-btn ${activeTab === 'delivery' ? 'active' : ''}`}
          onClick={() => setActiveTab('delivery')}
        >{translateText("Isporuka")}</button>
      </div>

      <div className="tab-content">
        {/* OPIS */}
        {activeTab === 'desc' && (
          <div className="tab-text-content">
            <h2 className="sr-only">{translateText("Opis proizvoda")}</h2>
            {description ? (
              <div>
                {language === 'en' && !translatedDescription && <p className="muted">{translateText('Ovaj opis je dostupan na srpskom jeziku.')}</p>}
                <div className={`rich-description${product.department === 'baterije' ? ' battery-description' : ''}`} lang={language === 'en' && !translatedDescription ? 'sr' : language} dangerouslySetInnerHTML={{ __html: descriptionHtml(description) }} />
              </div>
            ) : (
              <p className="empty-text">{translateText("Nema opisa.")}</p>
            )}
          </div>
        )}

        {activeTab === 'functions' && <ProductFeatures features={functions} embedded />}

        {/* SPECIFIKACIJE */}
        {!hideSpecs && (
          <div className="specs-wrapper" hidden={activeTab !== 'specs'}>
            <ProductSpecs product={product} embedded />
          </div>
        )}

        {/* [NOVO] RECENZIJE */}
        <section hidden={activeTab !== 'reviews'}>
          <h2 className="sr-only">{translateText("Recenzije proizvoda")}</h2>
          {reviews}
        </section>

        {/* ISPORUKA */}
        {(
          <div className="delivery-info" hidden={activeTab !== 'delivery'}>
            <h2 className="sr-only">{translateText("Isporuka i garancija")}</h2>
            <div className="delivery-item">
              <div className="del-icon">
                <Truck size={20} />
              </div>
              <div>
                <h3>{translateText("Besplatna Isporuka")}</h3>
                <p>{translateText("Za porudžbine od ")}{money(commerceSeoConfig.freeShippingThreshold)}{translateText(" nakon popusta.")}</p>
              </div>
            </div>
            <div className="delivery-item">
              <div className="del-icon">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3>{translateText(isDanielKlein ? "25 meseci garancije" : "2 Godine Garancije")}</h3>
                <p>{translateText("Zvanična garancija na mehanizam.")}</p>
              </div>
            </div>
            <div className="delivery-item">
              <div className="del-icon">
                <Package size={20} />
              </div>
              <div>
                <h3>{translateText("DajaShop pakovanje")}</h3>
                <p>{translateText("Sat stiže u DajaShop pakovanju, u kutiji i kesici.")}</p>
              </div>
            </div>
            <div className="delivery-item">
              <div className="del-icon"><RotateCcw size={20} /></div>
              <div>
                <h3>{translateText('Odustanak od kupovine u roku od {days} dana', { days: commerceSeoConfig.returnDays })}</h3>
                <p>{translateText('Kod odustanka od kupovine, kupac organizuje povrat i plaća poštarinu direktno kuriru.')}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
