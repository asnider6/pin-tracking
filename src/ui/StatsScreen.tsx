import { collectionStats, type Ranked } from "../domain/stats";
import type { DisplayContext } from "../domain/collection";
import { convert } from "../domain/currency";
import { formatMoney } from "../domain/money";
import type { Currency, Money, Pin } from "../domain/pin";
import { Sparkle } from "./Sparkle";

type Props = {
  readonly pins: readonly Pin[];
  readonly display: DisplayContext;
  readonly onDisplayCurrency: (currency: Currency) => void;
  readonly onOpen: (id: string) => void;
};

const differenceSentence = (difference: Money): string => {
  const amount = formatMoney({ ...difference, cents: Math.abs(difference.cents) });
  if (difference.cents === 0) return "Worth about what you paid";
  return `Worth about ${amount} ${difference.cents > 0 ? "more" : "less"} than you paid`;
};

/** A labelled list where each row is a name, a bar and a count. The count is also text, so it never depends on the bar. */
const BarList = ({ title, rows }: { title: string; rows: readonly Ranked[] }) => {
  const most = Math.max(1, ...rows.map((row) => row.count));
  return rows.length === 0 ? null : (
    <section className="stat-section" aria-label={title}>
      <h2>{title}</h2>
      <ul className="bars">
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <span className="meter" aria-hidden="true">
              <span style={{ width: `${(row.count / most) * 100}%` }} />
            </span>
            <span>{row.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};

const PinStat = ({
  label,
  pin,
  money,
  display,
  onOpen,
}: {
  label: string;
  pin: Pin | null;
  money: Money | null;
  display: DisplayContext;
  onOpen: (id: string) => void;
}) =>
  pin === null || money === null ? null : (
    <button type="button" className="stat-pin" onClick={() => onOpen(pin.id)}>
      {label}: {pin.name} <small>{formatMoney(convert(money, display.currency, display.rate))}</small>
    </button>
  );

export const StatsScreen = ({ pins, display, onDisplayCurrency, onOpen }: Props) => {
  const stats = collectionStats(pins, display);
  const none = stats.counts.owned === 0;
  const { mostValuable, mostExpensive } = stats;

  return (
    <div className="screen has-tabs">
      <header className="bar">
        <h1>Stats</h1>
        <div className="segmented" role="group" aria-label="Currency">
          {(["CAD", "USD"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={display.currency === value} onClick={() => onDisplayCurrency(value)}>
              {value}
            </button>
          ))}
        </div>
      </header>

      {none && (
        <div className="empty">
          <Sparkle className="empty-spark" />
          <p>Add some pins and your stats will appear here.</p>
        </div>
      )}

      {!none && (
        <>
          <p className="stat-counts">
            <span>
              {stats.counts.owned} {stats.counts.owned === 1 ? "pin" : "pins"} collected
            </span>
            <span>{stats.counts.wanted} on your wishlist</span>
            <span>{stats.counts.forTrade} for trade</span>
          </p>

          <section className="stat-section" aria-label="Money">
            <div className="stat-money">
              <span>
                Spent <strong>{formatMoney(stats.spent)}</strong>
              </span>
              <span>
                Worth <strong>{formatMoney(stats.worth)}</strong>
              </span>
            </div>
            {stats.difference !== null && <p className="intro">{differenceSentence(stats.difference)}</p>}
            <PinStat
              label="Most valuable"
              pin={mostValuable}
              money={mostValuable?.estimatedValue ?? null}
              display={display}
              onOpen={onOpen}
            />
            <PinStat
              label="Most expensive"
              pin={mostExpensive}
              money={mostExpensive?.pricePaid ?? null}
              display={display}
              onOpen={onOpen}
            />
          </section>

          <BarList title="Favorite characters" rows={stats.top.characters} />
          <BarList title="Favorite makers" rows={stats.top.makers} />
          <BarList title="Where they came from" rows={stats.top.sources} />
          <BarList title="Pins per year" rows={stats.acquiredPerYear.map(({ year, count }) => ({ label: String(year), count }))} />
        </>
      )}
    </div>
  );
};
