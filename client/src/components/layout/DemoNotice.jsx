import { Info } from "lucide-react";

const DemoNotice = () => (
  <aside
    className="flex items-center justify-center gap-2 bg-text px-3 py-2 text-center text-xs font-medium text-on-accent"
    aria-label="Portfolio demonstration"
  >
    <Info className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
    <p>
      Portfolio demo. Payments use the real Paystack API in test mode. No real charges, purchases or
      deliveries take place.
    </p>
  </aside>
);

export default DemoNotice;
