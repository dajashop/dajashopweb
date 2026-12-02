import { memo, useState } from 'react';
import { CheckCircle2, CircleAlert, Edit3, Eye } from 'lucide-react';
import ProgressiveImage from '../../../components/ui/ProgressiveImage.jsx';
import { qualityFields, qualityKey, rsd } from '../utils/workforce';

const date = (value) =>
  value
    ? new Date(value).toLocaleString('sr-RS', {
        timeZone: 'Europe/Belgrade',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Još nema unosa';
const status = (p) =>
  p.deletedAt
    ? 'Obrisan'
    : {
        approved: 'Odobren',
        changes_requested: 'Vraćen na doradu',
        pending: 'Na proveri',
      }[p.qualityReviewStatus] || 'Na proveri';

function WorkforceThumbnail({ src }) {
  const [shown, setShown] = useState(src);
  return (
    <span className="relative block h-16 w-16 shrink-0">
      {(shown === src ? [shown] : [shown, src]).map((url) => (
        <ProgressiveImage
          key={url}
          src={url}
          alt=""
          className="absolute inset-0 h-full w-full rounded-xl border border-neutral-100 bg-white object-contain"
          style={url === shown ? undefined : { opacity: 0 }}
          loading={url === shown ? 'lazy' : 'eager'}
          onLoad={url === shown ? undefined : () => setShown(url)}
        />
      ))}
    </span>
  );
}

const template = {
  name: 'Naziv artikla',
  sku: '000000',
  department: 'Odeljenje',
  brand: 'Brend',
  category: 'Kategorija',
  createdAt: '2026-01-01T12:00:00Z',
  updatedAt: '2026-01-01T12:00:00Z',
  effectiveRateMinor: 3000,
  qualityReviewStatus: 'pending',
  qualityMissing: ['Opis'],
  qualityChecks: qualityFields.map(([key, label]) => ({
    key,
    label: label + ({ features: ' (0/3)', specs: ' (0/5)', images: ' (0/1)' }[key] || ''),
    complete: false,
  })),
};
const deletedTemplate = { ...template, deletedAt: true };
const approvedTemplate = { ...template, qualityReviewStatus: 'approved' };
export default memo(function WorkforceProductRow({
  product,
  statusFilter,
  returned,
  busy,
  onEdit,
  onApprove,
  onFilter,
}) {
  const placeholder = !product;
  product ??=
    statusFilter === 'deleted' ? deletedTemplate : statusFilter === 'approved' ? approvedTemplate : template;
  return (
    <tr
      aria-hidden={placeholder || undefined}
      inert={placeholder || undefined}
      className={`wf-product-row ${placeholder ? 'wf-product-placeholder' : ''} ${
        product.deletedAt
          ? 'bg-neutral-50 text-neutral-400'
          : product.qualityReviewStatus === 'changes_requested'
            ? 'bg-amber-50'
            : ''
      }`}
    >
      <td className="p-4">
        <div className="wf-cell">
          <div className="flex items-center gap-3">
            {placeholder ? (
              <span className="wf-photo-placeholder h-16 w-16 shrink-0 rounded-xl" />
            ) : (
              <WorkforceThumbnail
                src={product.thumbnailUrl || product.primaryImageUrl || '/placeholder-watch.svg'}
              />
            )}
            <div>
              <strong>{product.name}</strong>
              <p className="mt-1 text-xs text-neutral-500">Šifra: {product.sku || '—'}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {[product.department, product.brand, product.category].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap p-4">
        <div className="wf-cell">
          <b>
            {product.compensationApprovedAt
              ? `Obračunato: ${rsd(product.compensationAmountMinor)}`
              : `Naknada: ${rsd(product.effectiveRateMinor)}`}
          </b>
        </div>
      </td>
      <td className="max-w-md p-4">
        <div className="wf-cell">
          <button
            type="button"
            className="font-semibold hover:underline"
            onClick={() =>
              onFilter({ status: product.deletedAt ? 'deleted' : product.qualityReviewStatus || 'pending' })
            }
          >
            {status(product)}
          </button>
          {returned && <p className="mt-1 text-xs">Broj vraćanja · {product.returnCount}</p>}
          {!product.deletedAt && (
            <>
              {product.qualityChecks?.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {product.qualityChecks.map((check) => {
                    const field = qualityKey(check);
                    const canFilter = Boolean(field);
                    const Badge = canFilter ? 'button' : 'span';
                    return (
                      <Badge
                        title={
                          canFilter
                            ? (check.complete
                                ? 'Prikaži artikle sa podatkom · '
                                : 'Prikaži artikle bez podatka · ') + check.label
                            : undefined
                        }
                        onClick={
                          canFilter
                            ? () => onFilter({ [check.complete ? 'present' : 'missing']: [field] })
                            : undefined
                        }
                        key={check.label}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium ${
                          check.complete
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                      >
                        {check.complete ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
                        {check.label}
                      </Badge>
                    );
                  })}
                </div>
              ) : (
                <ul className="mt-2 space-y-1 text-xs text-amber-800">
                  {product.qualityMissing?.map((item) => (
                    <li key={item}>Nedostaje: {item}</li>
                  ))}
                </ul>
              )}
              {product.qualityChecks?.length > 0 && !product.qualityMissing?.length && (
                <p className="mt-2 text-xs font-medium text-emerald-700">
                  Kompletan artikal — spreman za odobrenje
                </p>
              )}
              {product.qualityReviewNote && (
                <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-amber-200 bg-amber-100/50 p-2 text-xs text-amber-900">
                  <b>Vaša napomena:</b> {product.qualityReviewNote}
                </p>
              )}
            </>
          )}
        </div>
      </td>
      <td className="p-4 text-xs text-neutral-500">
        <div className="wf-cell">
          <p>{date(product.createdAt)}</p>
          <p className="mt-2">Izmena: {date(product.updatedAt)}</p>
        </div>
      </td>
      <td className="p-4">
        <div className="wf-cell">
          {!product.deletedAt && (
            <div className="flex flex-col items-start gap-2">
              <div className="flex gap-2">
                <a
                  href={`/product/${product.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Pogledaj proizvod"
                  className="rounded-lg border p-2"
                >
                  <Eye size={16} />
                </a>
                <button
                  disabled={busy}
                  title="Izmeni proizvod i napiši napomenu"
                  className="flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                  onClick={() => onEdit(product)}
                >
                  <Edit3 size={14} /> Izmeni
                </button>
              </div>
              {product.qualityReviewStatus !== 'approved' && (
                <button
                  disabled={busy}
                  title="Odobri jednom za obračun"
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                  onClick={() => onApprove(product)}
                >
                  Odobri za obračun
                </button>
              )}
              <button
                disabled={busy}
                className="text-xs font-semibold text-amber-800"
                onClick={() => onEdit(product)}
              >
                Napiši zadatak za doradu
              </button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
});
