import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Inbox,
  Sparkles,
} from 'lucide-react';
import { NAMES, date, number } from './supplierLinkDisplay';

const groups = [
  { key: 'restocked', count: 'restocked', label: 'Vratilo se na stanje', Icon: ArrowUpRight },
  { key: 'sold_out', count: 'soldOut', label: 'Nestalo sa stanja', Icon: ArrowDownRight },
  { key: 'first', count: 'first', label: 'Prva potvrda zalihe', Icon: Sparkles },
];

export default function SupplierStockInbox({
  data,
  current,
  filter,
  onFilter,
  onPage,
  canGoBack,
  onBack,
  onRead,
  onOpen,
  busy,
  error,
  onRetry,
}) {
  const [expanded, setExpanded] = useState(false);
  const page = current ? data.items : [];
  const rows = expanded ? page : page.slice(0, 3);
  const count = (data.restocked || 0) + (data.soldOut || 0) + (data.first || 0);
  return (
    <section className="si-inbox" aria-labelledby="si-heading">
      <header>
        <div className="si-heading">
          <span className="si-inbox-icon">
            <Inbox size={25} />
          </span>
          <div>
            <h3 id="si-heading">Promene zaliha</h3>
            <p>Promene kod dobavljača koje još nisi označio kao viđene.</p>
          </div>
        </div>
      </header>
      <div className="si-lanes">
        {groups.map((group) => {
          const { key, label, Icon } = group;
          return (
            <button
              key={key}
              type="button"
              data-kind={key}
              aria-pressed={filter.kind === key && !filter.reviewed}
              onClick={() =>
                onFilter({ kind: filter.kind === key && !filter.reviewed ? '' : key, reviewed: false })
              }
            >
              <span className="si-signal">
                <Icon size={21} />
              </span>
              <span>{label}</span>
              <strong>{data[group.count] == null ? '—' : number(data[group.count])}</strong>
            </button>
          );
        })}
      </div>
      <div className="si-toolbar">
        <div className="si-tabs" role="group" aria-label="Pregled promena">
          <button
            type="button"
            aria-pressed={!filter.reviewed && !filter.kind}
            onClick={() => onFilter({ kind: '', reviewed: false })}
          >
            Sve nove {data.items && <b>{number(count)}</b>}
          </button>
          <button
            type="button"
            aria-pressed={filter.reviewed}
            onClick={() => onFilter({ kind: '', reviewed: true })}
          >
            <Clock3 size={15} /> Pregledane
          </button>
        </div>
        {!filter.reviewed && rows.length > 0 && (
          <button
            type="button"
            className="si-read"
            disabled={busy}
            onClick={() => onRead(rows.map((row) => row.id))}
          >
            <CheckCheck size={16} /> Označi prikazane kao viđene ({rows.length})
          </button>
        )}
      </div>
      {error ? (
        <div className="si-empty" role="alert">
          {error}{' '}
          <button type="button" onClick={onRetry}>
            Pokušaj ponovo
          </button>
        </div>
      ) : !current ? (
        <p className="si-empty" role="status">
          Učitavanje promena…
        </p>
      ) : rows.length ? (
        <ul className="si-events">
          {rows.map((row) => (
            <li key={row.id} data-kind={row.kind}>
              <div>
                <button type="button" className="si-model" onClick={() => onOpen(row.productId)}>
                  {row.productName}
                </button>
                <span className="si-source">{NAMES[row.providerCode]}</span>
              </div>
              <div>
                <strong>
                  {row.kind === 'first'
                    ? 'Prva potvrda'
                    : row.kind === 'restocked'
                      ? 'Vratilo se na stanje'
                      : 'Nestalo sa stanja'}
                </strong>
                <span className="si-event-state" data-stock={row.stock}>
                  {row.stock === 'in_stock' ? 'Na stanju' : 'Nema na stanju'}
                </span>
              </div>
              <time dateTime={row.changedAt}>{date(row.changedAt)}</time>
              {!filter.reviewed && (
                <button
                  type="button"
                  className="si-read"
                  aria-label={`Označi kao viđeno: ${row.productName}, ${NAMES[row.providerCode]}`}
                  disabled={busy}
                  onClick={() => onRead([row.id])}
                >
                  <Check size={16} /> Viđeno
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="si-empty">
          {filter.reviewed
            ? 'Još nema pregledanih promena na ovoj strani.'
            : 'Nema novih promena u ovom pregledu.'}
        </p>
      )}
      {page.length > 3 && (
        <button
          type="button"
          className="si-expand"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Prikaži manje promena' : `Prikaži još promena (${page.length - rows.length})`}
        </button>
      )}
      {(canGoBack || (current && data.hasMore && expanded)) && (
        <div className="si-pager">
          <button type="button" disabled={!canGoBack || busy} onClick={onBack}>
            <ChevronLeft size={16} /> Prethodne
          </button>
          <button
            type="button"
            disabled={!current || !expanded || !data.hasMore || busy}
            onClick={() => onPage(page[page.length - 1].id)}
          >
            Starije <ChevronRight size={16} />
          </button>
        </div>
      )}
    </section>
  );
}
