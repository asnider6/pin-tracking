import type { ChangelogEntry } from "../changelog";

type Props = { readonly entries: readonly ChangelogEntry[]; readonly currentVersion: string; readonly onBack: () => void };

export const WhatsNewScreen = ({ entries, currentVersion, onBack }: Props) => (
  <div className="screen">
    <header className="bar">
      <h1>What's new</h1>
      <button type="button" onClick={onBack}>
        Back
      </button>
    </header>
    <p className="intro">You have version {currentVersion}. The app updates itself when you open it with a connection.</p>
    {entries.map((entry) => (
      <section key={entry.version} className="release">
        <h2>
          Version {entry.version} <small>{entry.date}</small>
        </h2>
        <ul>
          {entry.changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);
