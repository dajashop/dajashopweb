import { useEffect, useRef, useState } from 'react';
import { useInView } from 'framer-motion';
import { adminCatalogApi } from '../../../services/dajaPlatform';

const messages = {
  unique: '✓ Naslov i opis nisu duplikat u katalogu',
  duplicate: '⚠ Naslov ili opis se ponavlja na drugom artiklu',
  unavailable: 'Provera duplikata trenutno nije dostupna.',
};

export default function SeoDuplicateCheck({ productId, title, description }) {
  const ref = useRef(null);
  const visible = useInView(ref, { once: true });
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!visible || (!title && !description)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { duplicate } = await adminCatalogApi.checkSeoDuplicate(
          { productId, title, description },
          controller.signal,
        );
        if (!controller.signal.aborted) setResult(duplicate ? 'duplicate' : 'unique');
      } catch {
        if (!controller.signal.aborted) setResult('unavailable');
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, productId, title, description]);

  const color = { unique: 'text-emerald-700', duplicate: 'text-amber-700' };
  return (
    <span ref={ref} className={color[result] || 'text-neutral-500'}>
      {messages[result] || (title || description ? 'Provera duplikata…' : 'Unesite naslov ili opis za proveru duplikata.')}
    </span>
  );
}
