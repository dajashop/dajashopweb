import { useStorefront } from '../localization/StorefrontContext.jsx';
const covers={ORIENT:'/images/TAC08002F0.jpg','ORIENT STAR':'/images/home/service-1280.webp','DANIEL KLEIN':'/images/home/hero-daniel-klein-1519.webp',CASIO:'/images/home/g-shock-1600.webp','Q&Q':'/images/QB64J202Y.jpg'};
export function MagazineCredit({photo}){
  const {t}=useStorefront();
  if(!photo?.author||!photo.creditUrl)return null;
  return <span className="magazine-photo-credit"><a href={photo.creditUrl} target="_blank" rel="noopener noreferrer">{t('Fotografija: {author}',{author:photo.author})}{photo.provider?` / ${photo.provider}`:''}</a>{photo.licenseName&&<><a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.licenseName}</a><span>{t('Prilagođena veličina i kadar.')}</span></>}</span>;
}
export default function MagazineVisual({brand='CASIO',product,photo,priority=false,caption=false,sizes='(max-width: 900px) 92vw, (max-width: 1100px) calc(92vw - 274px), (max-width: 1740px) calc(92vw - 322px), 1278px'}){
  const {t}=useStorefront();
  const src=photo?.src||product?.images?.[0]?.url||product?.mainImageUrl||covers[brand]||covers.CASIO;
  const alt=photo?t(photo.alt):product?`${product.brand || brand} ${product.name}`:t('Ilustracija iz sveta satova');
  const productPhoto=photo?Boolean(photo.product):Boolean(product)||['ORIENT','Q&Q'].includes(brand);
  const srcSet=photo?.small?[`${photo.small} ${photo.smallWidth||640}w`,...(photo.medium?[`${photo.medium} 960w`]:[]),...(photo.large?[`${photo.large} 1280w`]:[]),`${photo.src} ${photo.width||1600}w`].join(', '):undefined;
  return <figure className={`magazine-visual ${productPhoto?'magazine-visual--product':'magazine-visual--scene'}${photo?.panorama?' magazine-visual--panorama':''}`} style={photo?.panorama?{'--magazine-photo-ratio':photo.panorama}:undefined}><div className="magazine-visual__frame"><img src={src} srcSet={srcSet} sizes={srcSet?sizes:undefined} alt={alt} style={photo?.position?{objectPosition:photo.position}:undefined} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async" width={photo?.width||1600} height="1000"/></div>{caption&&<figcaption><span>{photo?t(photo.caption):product?alt:t('Ilustrativna fotografija; nije prikaz najavljenog modela.')}</span><MagazineCredit photo={photo}/></figcaption>}</figure>;
}
