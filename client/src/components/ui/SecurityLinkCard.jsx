import { Link } from "react-router-dom";
import { ChevronLeft, ShieldCheck } from "lucide-react";

export default function SecurityLinkCard({
  title,
  description,
  icon: Icon = ShieldCheck,
  children,
}) {
  return (
    <main className="min-h-screen bg-background-soft px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl">
        {/* Brand and return navigation */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" aria-label="Nriju home">
            <img
              src="/assets/logos/nriju-logo-full-colour.png"
              alt="Nriju"
              className="h-9 w-auto object-contain"
            />
          </Link>
          <Link to="/" className="btn-outline">
            <ChevronLeft className="h-4 w-4" /> Back to shop
          </Link>
        </div>
        {/* Security action card */}
        <section className="account-card sm:p-8">
          <div className="mb-6 border-b border-border-soft pb-6">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-primary">
              <Icon className="h-7 w-7" aria-hidden="true" />
            </div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary">
              Nriju account security
            </p>
            <h1 className="font-heading text-2xl font-bold text-text sm:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-text-secondary">{description}</p>
          </div>
          {children}
        </section>
        {/* Support link */}
        <p className="mt-5 text-center text-xs text-text-secondary">
          Need assistance?{" "}
          <Link to="/help" className="font-semibold text-primary underline">
            Visit the Help Centre
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
