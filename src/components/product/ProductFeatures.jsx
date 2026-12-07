import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React from 'react';
import './ProductFeatures.css';
import { visibleProductFeatures } from '../../utils/catalogPresentation.js';

const ProductFeatures = ({ product, features = visibleProductFeatures(product?.features), embedded = false }) => {
  const { t: translateText } = useStorefront();

  if (!features.length) return null;
  return (
    <div className={embedded ? "product-features product-features--embedded" : "product-features"}>
      <h2 className={embedded ? "sr-only" : "features-heading"}>{translateText(embedded ? "Funkcije" : "Napredne Funkcije")}</h2>

      <div className="features-list">
        {features.map((feature, index) => (
          <div className="feature-row" key={index} data-function-index={embedded ? index : undefined} tabIndex={embedded ? -1 : undefined}>
            <strong className="feature-title">{translateText(feature.title)}</strong>
            {feature.subtitle && <span className="feature-subtitle">{translateText(feature.subtitle)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
};

export default ProductFeatures;
