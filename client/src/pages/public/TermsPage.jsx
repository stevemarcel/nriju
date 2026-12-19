import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";
import { PublicPageShell } from "../../components/public/PublicPageShell";
import { Gavel, FileText, ShoppingBag, Truck, Shield } from "lucide-react";
import { usePublicSettings } from "../../hooks/usePublicSettings";

// * Terms highlights.
const TERMS_HIGHLIGHTS = [
  {
    icon: ShoppingBag,
    title: "By using Nriju",
    desc: "You accept these terms and our privacy policy.",
  },
  {
    icon: Truck,
    title: "Orders",
    desc: "Orders and payments are simulated; no goods are sold or delivered.",
  },
  {
    icon: Shield,
    title: "Account",
    desc: "You're responsible for keeping your account details secure.",
  },
];

// * Terms section numbers.
const TERMS_SECTION_NUMBERS = [1, 2, 3, 4, 5, 6];

const TermsPage = () => {
  // * Public business settings.
  const { data: s, isPending } = usePublicSettings();
  // * Terms.
  const terms = s?.terms_and_conditions;

  return (
    <PublicPageShell
      eyebrow="Legal"
      title="Terms & Conditions"
      description="Terms for using this portfolio demonstration and sample commerce policies."
      image="/assets/about/about-hero.webp"
      compact
    >
      <section className="mx-auto max-w-4xl">
        <ShowcasePolicyNotice>
          Nriju is a portfolio demonstration, not an operating food store. Orders, prices, VAT, delivery and pickup are simulated. Payments use the real Paystack API in test mode only; do not enter real card details.
        </ShowcasePolicyNotice>
        {/* Terms overview */}
        <div className="grid sm:grid-cols-3 gap-6 mb-12">
          {TERMS_HIGHLIGHTS.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="account-card text-center">
                <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 flex items-center justify-center mb-4">
                  <Icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-heading font-semibold mb-2">{c.title}</h3>
                <p className="text-sm text-text-secondary">{c.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="account-card mb-6 sm:p-8">
          <h2 className="font-heading text-xl font-bold mb-3">Using the showcase</h2>
          <div className="space-y-3 text-sm leading-relaxed text-text-secondary">
            <p>
              Explore the application using your own account and fictional order details. Keep your
              credentials private and do not attempt to access another person's account or staff
              workspace without permission.
            </p>
            <p>
              Test orders do not create a purchase or delivery agreement. The showcase may be
              unavailable or reset as part of maintenance. Real account data is handled as
              described in our privacy policy.
            </p>
            <p>
              Nothing in these terms limits rights that cannot lawfully be excluded.
            </p>
          </div>
        </div>

        {/* Illustrative commercial terms */}
        <div className="account-card sm:p-8">
          <h2 className="font-heading text-2xl font-bold mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" /> Example commercial terms
          </h2>
          <p className="mb-4 text-sm leading-relaxed text-text-secondary">
            The following sample terms illustrate how the fictional store might operate. They are
            not commercial commitments and do not override the showcase terms above.
          </p>
          {isPending ? (
            <div className="space-y-3">
              {TERMS_SECTION_NUMBERS.map((i) => (
                <div key={i} className="h-4 nr-skeleton" />
              ))}
            </div>
          ) : terms ? (
            <div className="text-text-secondary text-sm leading-7 whitespace-pre-line">{terms}</div>
          ) : (
            <div className="text-text-secondary text-sm leading-relaxed space-y-6">
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">1. Acceptance</h3>
                <p>
                  By accessing or placing an order through Nriju, you agree to be bound by these
                  Terms and Conditions and our Privacy Policy.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">2. Orders</h3>
                <p>
                  All orders are subject to availability. We reserve the right to refuse or cancel
                  any order at our discretion, including where an item is out of stock or pricing is
                  incorrect.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">3. Pricing & Payment</h3>
                <p>
                  Prices are quoted in Nigerian Naira and include VAT where applicable. Payment is
                  due at the time of order. We accept card payments through Paystack and cash on
                  pickup.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">4. Delivery</h3>
                <p>
                  Delivery times are estimates and not guaranteed. Risk in the goods passes to you
                  on delivery or pickup, as applicable.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">5. Account Security</h3>
                <p>
                  You are responsible for maintaining the confidentiality of your account
                  credentials and for all activity under your account.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">
                  6. Limitation of Liability
                </h3>
                <p>
                  Nriju's liability is limited to the value of the goods purchased. We are not
                  liable for indirect or consequential losses.
                </p>
              </div>
              <div>
                <h3 className="font-heading font-semibold text-text mb-2">7. Governing Law</h3>
                <p>
                  These terms are governed by the laws of the Federal Republic of Nigeria. Any
                  dispute shall be resolved in the courts of Lagos.
                </p>
              </div>
              <p className="text-xs text-text-secondary pt-4 border-t border-border">
                Last updated: October 2026.
              </p>
            </div>
          )}
        </div>

        {/* Legal contact */}
        <div className="mt-6 flex items-center gap-2 text-sm text-text-secondary">
          <Gavel className="w-4 h-4 text-primary" />
          Questions about the showcase?{" "}
          <a href="mailto:just.stevemarcel@gmail.com" className="text-primary hover:underline ml-1">
            Contact the project maintainer
          </a>
        </div>
      </section>
    </PublicPageShell>
  );
};

export default TermsPage;
