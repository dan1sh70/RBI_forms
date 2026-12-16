// <option>s for a currency <select>: currencies with rates set come first, then every other
// active currency, so the usual ones stay at the top of a list of 150+ ISO currencies.
const hasRate = (c) => Number(c.exchangeRate) > 0 || Number(c.buyRate) > 0 || Number(c.sellRate) > 0;

export default function CurrencyOptions({ currencies, withName = false }) {
  const label = (c) => (withName ? `${c.code} — ${c.name}` : c.code);
  const opt = (c) => (
    <option key={c._id || c.code} value={c.code} title={c.name}>
      {label(c)}
    </option>
  );
  const rated = currencies.filter(hasRate);
  const others = currencies.filter((c) => !hasRate(c));
  if (!rated.length || !others.length) return currencies.map(opt);
  return (
    <>
      <optgroup label="Rates set">{rated.map(opt)}</optgroup>
      <optgroup label="Other currencies (enter rate)">{others.map(opt)}</optgroup>
    </>
  );
}
