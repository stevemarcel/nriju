export function PublicPageShell({
  eyebrow,
  title,
  description,
  image,
  imageAlt = "",
  actions,
  children,
  compact = false,
}) {
  return (
    <div className="bg-background-soft">
      <section className="px-4 pb-10 pt-6 sm:px-6 sm:pb-14 sm:pt-8 lg:px-8">
        <div className="mx-auto max-w-7xl">
          {/* Page introduction */}
          <div className="public-hero overflow-hidden">
            <div className="grid gap-0 lg:grid-cols-[minmax(0,1.15fr)_24rem] xl:grid-cols-[minmax(0,1.15fr)_28rem]">
              {/* Hero heading and actions */}
              <div className="relative p-6 sm:p-8 lg:p-10 xl:p-12">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-accent-soft"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-16 left-10 h-40 w-40 rounded-full border border-primary/10"
                />
                <div className="relative max-w-3xl">
                  {eyebrow ? (
                    <p className="text-xs font-bold uppercase tracking-[0.24em] text-primary">
                      {eyebrow}
                    </p>
                  ) : null}
                  <h1 className="mt-3 font-heading text-3xl font-bold leading-tight text-text sm:text-4xl lg:text-5xl">
                    {title}
                  </h1>
                  {description ? (
                    <p className="mt-4 max-w-2xl text-sm leading-7 text-text-secondary sm:text-base">
                      {description}
                    </p>
                  ) : null}
                  {actions ? <div className="mt-6 flex flex-wrap gap-3">{actions}</div> : null}
                </div>
              </div>
              {/* Hero image and brand message */}
              <div className="public-hero-visual relative min-h-64 bg-text/95 lg:min-h-full">
                {image ? (
                  <img
                    src={image}
                    alt={imageAlt}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : null}
                <div className="absolute inset-0 bg-linear-to-t from-text/90 via-text/45 to-text/15" />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                  <div className="rounded-card border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/70">
                      Nriju
                    </p>
                    <p className="mt-2 text-sm leading-6 text-white/90">
                      Freshly prepared food, packaged proteins and dependable fulfilment designed
                      around your everyday convenience.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {/* Page content */}
          <div className={compact ? "mt-6" : "mt-8 sm:mt-10"}>{children}</div>
        </div>
      </section>
    </div>
  );
}

export function PublicCard({ className = "", children }) {
  return <div className={`account-card ${className}`}>{children}</div>;
}

export function PublicSectionTitle({ eyebrow, title, description, action }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 lg:flex-row lg:items-end lg:justify-between">
      {/* Section heading */}
      <div>
        {eyebrow ? (
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">{eyebrow}</p>
        ) : null}
        <h2 className="mt-2 font-heading text-2xl font-bold text-text sm:text-3xl">{title}</h2>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">{description}</p>
        ) : null}
      </div>
      {/* Optional section action */}
      {action}
    </div>
  );
}
