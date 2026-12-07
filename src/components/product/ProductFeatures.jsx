import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React from 'react';
import './ProductFeatures.css';
import { EDIFICE_ECB_2300D_2AEF_ID, visibleProductFeatures } from '../../utils/catalogPresentation.js';

const ProductFeatures = ({ product }) => {
  const { t: translateText } = useStorefront();

  if (
    !product ||
    !product.features ||
    !Array.isArray(product.features) ||
    product.features.length === 0
  ) {
    return null;
  }

  const validFeatures = visibleProductFeatures(product.features);

  if (validFeatures.length === 0) return null;

  const showTechnologies = product.id === EDIFICE_ECB_2300D_2AEF_ID;
  return (
    <div className={showTechnologies ? "product-features product-features--technologies" : "product-features"}>
      <h2 className="features-heading">{translateText(showTechnologies ? "Tehnologije" : "Napredne Funkcije")}</h2>

      <div className="features-list">
        {validFeatures.map((feature, index) => (
          <div className="feature-row" key={index}>
            <span className="feature-title">{translateText(feature.title)}</span>
            <span className="feature-subtitle">{translateText(feature.subtitle)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ProductFeatures;
