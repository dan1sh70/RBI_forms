const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n ?? '');
export const showDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v).split('-').reverse().join('/') : v ?? '');

// Long headings like "AD/FFMC/RMC" may break after a slash.
const heading = (label) => label.split(/(?<=\/)(?=\S)/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

// "II. Add Purchases" shows its number in a gutter, so lines without one align under the text.
function Particulars({ label }) {
  const m = /^([IVX]+\.)\s+(.*)$/.exec(label || '');
  return (
    <span className="flex">
      <span className="stmt-num">{m ? m[1] : ''}</span>
      <span>{m ? m[2] : label}</span>
    </span>
  );
}

/**
 * A report laid out as a formal statement: company and licence, title band, branch and period,
 * then whatever table the report has. `statement` comes from the server and is the same title block
 * the PDF prints.
 */
export function Statement({ title, statement, notes = [], footer = null, children }) {
  const co = statement?.company || {};
  const meta = [...(co.licence ? [['RBI Licence No.', co.licence]] : []), ...(statement?.meta || [])];
  const allNotes = [...(statement?.notes || []), ...notes].filter(Boolean);
  return (
    <section className="stmt" aria-label={title}>
      {co.name && (
        <header className="stmt-head">
          <div>
            <div className="text-base font-bold text-navy-800 leading-tight">{co.name}</div>
            <div className="mt-0.5 text-xs text-slate-500">{[co.category, co.address].filter(Boolean).join(' · ')}</div>
          </div>
        </header>
      )}
      <h2 className="stmt-band">{title}</h2>
      {meta.length > 0 && (
        <dl className="stmt-meta">
          {meta.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
      {footer}
      {allNotes.length > 0 && (
        <div className="stmt-notes">
          {allNotes.map((n) => (
            <div key={n}>{n}</div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * The ruled table inside a statement. Columns use the server's shape: { key, label, number, align, date, nowrap, group }.
 * `renderCell(column, row)` may return something richer than the plain value, or undefined to keep it.
 */
export function StatementTable({ columns, rows, totalsRow = null, renderCell, empty = 'Nothing to report for this period.' }) {
  const ledger = columns[0]?.key === 'label';
  const grouped = columns.some((c) => c.group);
  const cls = (c) => (c.number || c.align === 'right' ? 'num' : c.date || c.nowrap ? 'fit' : '');
  const value = (c, v) => (c.number ? fmt(v) : c.date ? showDate(v) : v ?? '');

  const headCells = [];
  for (let i = 0; i < columns.length; ) {
    const c = columns[i];
    let n = 1;
    while (c.group && columns[i + n]?.group === c.group) n += 1;
    headCells.push(
      c.group ? (
        <th key={c.group + i} colSpan={n} scope="colgroup" className="is-group">{c.group}</th>
      ) : (
        <th key={c.key} rowSpan={grouped ? 2 : undefined} scope="col" className={cls(c)}>{heading(c.label)}</th>
      )
    );
    i += n;
  }

  // In the total row the words run across the empty cells beside them.
  const totalCells = [];
  if (totalsRow) {
    const has = (c) => totalsRow[c.key] !== undefined && totalsRow[c.key] !== '';
    const first = columns.findIndex(has);
    let end = first + 1;
    if (first >= 0 && !columns[first].number) while (end < columns.length && !has(columns[end])) end += 1;
    totalCells.push(<td key="words" colSpan={end} className={columns[first]?.number ? 'num' : ''}>{first >= 0 && value(columns[first], totalsRow[columns[first].key])}</td>);
    columns.slice(end).forEach((c) => totalCells.push(<td key={c.key} className={cls(c)}>{value(c, totalsRow[c.key])}</td>));
  }

  return (
    <div className="stmt-scroll">
      <table className={`stmt-table ${ledger ? 'is-ledger' : ''} ${columns.length > 12 ? 'is-wide' : ''}`}>
        <thead>
          <tr>{headCells}</tr>
          {grouped && (
            <tr>
              {columns.filter((c) => c.group).map((c) => (
                <th key={c.key} scope="col" className={cls(c)}>{heading(c.label)}</th>
              ))}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={i}
              className={[r._bold ? (ledger && i === rows.length - 1 ? 'is-total' : 'is-subtotal') : '', r.status === 'reversed' ? 'is-reversed' : ''].join(' ').trim() || undefined}
            >
              {columns.map((c) => (
                <td key={c.key} data-col={c.key} className={`${cls(c)} ${c.number && r[c.key] === 0 && !r._bold ? 'zero' : ''}`}>
                  {renderCell?.(c, r) ?? (c.key === 'label' ? <Particulars label={r.label} /> : value(c, r[c.key]))}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={columns.length}><div className="empty-state auto">{empty}</div></td>
            </tr>
          )}
        </tbody>
        {totalsRow && rows.length > 0 && (
          <tfoot>
            <tr>{totalCells}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
