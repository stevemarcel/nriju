import { Check, LayoutGrid } from "lucide-react";
import { getCategoryIcon } from "../../utils/categoryIcons";

const ShopCategoryButton = ({ category, selected, onSelect, compact = false }) => {
  // * Category selection and display metadata.
  const isAll = !category;
  const Icon = isAll ? LayoutGrid : getCategoryIcon(category.name).Icon;
  const label = isAll ? "All products" : category.name;

  if (compact) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-chip border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
          selected
            ? "border-primary bg-primary text-on-accent"
            : "border-border bg-background text-text-secondary nr-hover-border nr-hover-text"
        }`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex min-h-11 w-full items-center gap-3 rounded-button px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
        selected
          ? "bg-accent-soft font-semibold text-primary"
          : "text-text-secondary nr-hover-tint nr-hover-ink"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
};

export default ShopCategoryButton;
