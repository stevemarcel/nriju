import { Link } from "react-router-dom";
import { ChevronRight, ShieldCheck, ShoppingBag } from "lucide-react";

// Default account benefits
const DEFAULT_BULLETS = [
  "Secure email-first account protection",
  "Fast checkout for pickup or delivery",
  "Order history, receipts and account support",
];

export default function AuthPageShell({
  eyebrow,
  title,
  description,
  image,
  imageAlt = "",
  bullets = DEFAULT_BULLETS,
  helper,
  footer,
  children,
}) {
  return (
    <div className="bg-background-soft px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[minmax(0,1.1fr)_30rem] xl:grid-cols-[minmax(0,1.1fr)_34rem]">
        {/* Account introduction */}
        <section className="public-hero relative overflow-hidden">
          {/* Hero image and overlay */}
          {image ? (
            <img
              src={image}
              alt={imageAlt}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-linear-to-br from-text/90 via-text/65 to-primary/65" />
          <div className="relative flex h-full min-h-72 flex-col justify-between p-6 sm:p-8 lg:min-h-168 lg:p-10 xl:p-12">
            {/* Page heading */}
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-2 rounded-chip bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-white/85">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {eyebrow}
              </p>
              <h1 className="mt-5 font-heading text-3xl font-bold leading-tight text-white sm:text-4xl xl:text-5xl">
                {title}
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-7 text-white/85 sm:text-base">
                {description}
              </p>
            </div>

            <div className="space-y-5">
              {/* Account benefits */}
              <div className="rounded-card border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/70">
                  Why customers use their Nriju account
                </p>
                <ul className="mt-4 space-y-3">
                  {bullets.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-3 text-sm leading-6 text-white/90"
                    >
                      <span className="mt-1 inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-secondary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {/* Return to storefront */}
              <Link
                to="/shop"
                className="nr-focus inline-flex items-center gap-2 rounded-button px-3 py-2 text-sm font-semibold text-white nr-hover-inverse"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Continue browsing the shop
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Authentication form */}
        <section className="account-card lg:p-8">
          {/* Optional form guidance */}
          {helper ? <div className="mb-5">{helper}</div> : null}
          {children}
          {/* Optional form footer */}
          {footer ? <div className="mt-6 border-t border-border-soft pt-5">{footer}</div> : null}
        </section>
      </div>
    </div>
  );
}
