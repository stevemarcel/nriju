import { Info } from "lucide-react";

// ? Distinguish illustrative commerce from actual use of the portfolio application.
const ShowcasePolicyNotice = ({ children }) => (
  <aside
    aria-label="About this demonstration"
    className="mb-6 flex items-start gap-3 rounded-card border border-border bg-accent-soft p-4 text-sm leading-relaxed text-text"
  >
    <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
    <div>
      <p className="mb-1 font-semibold">Portfolio demonstration</p>
      <p>{children}</p>
    </div>
  </aside>
);

export default ShowcasePolicyNotice;
