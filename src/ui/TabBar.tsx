export type Tab = "collection" | "wishlist" | "sets" | "stats";

const TABS: readonly { readonly tab: Tab; readonly label: string }[] = [
  { tab: "collection", label: "Collection" },
  { tab: "wishlist", label: "Wishlist" },
  { tab: "sets", label: "Sets" },
  { tab: "stats", label: "Stats" },
];

/** The bar along the bottom of the list screens. */
export const TabBar = ({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) => (
  <nav className="tabbar" aria-label="Sections">
    {TABS.map(({ tab, label }) => (
      <button key={tab} type="button" aria-current={active === tab ? "page" : undefined} onClick={() => onChange(tab)}>
        {label}
      </button>
    ))}
  </nav>
);
