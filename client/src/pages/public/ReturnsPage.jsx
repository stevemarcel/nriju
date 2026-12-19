import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  RefreshCw,
  Clock,
  CheckCircle,
  Phone,
  Mail,
  ShoppingCart,
  Truck,
  HelpCircle,
  RotateCcw,
  ChevronRight,
} from "lucide-react";
import { FaInstagram, FaFacebookF, FaWhatsapp } from "react-icons/fa";
import { usePublicSettings } from "../../hooks/usePublicSettings";
import { phoneHref, socialProfileHref, whatsappHref } from "../../utils/contactLinks";

// * Return steps.
const RETURN_STEPS = [1, 2, 3, 4];

// * Declarations
const HERO_IMAGE = "/assets/returns/returns-hero.webp";

const QUICK_LINKS = [
  { label: "Shop", to: "/shop", icon: ShoppingCart, primary: true },
  { label: "Delivery Info", to: "/delivery", icon: Truck },
  { label: "FAQ", to: "/faq", icon: HelpCircle },
  { label: "Returns", to: "/returns", icon: RotateCcw },
];

const FEATURES = [
  {
    icon: Clock,
    title: "30-Min Window",
    desc: "Report issues within 30 minutes of delivery for a remake or refund.",
  },
  {
    icon: RefreshCw,
    title: "Freshness Guarantee",
    desc: "Cold, wrong, or incomplete orders are remade or refunded - no questions.",
  },
  {
    icon: CheckCircle,
    title: "Easy Process",
    desc: "Contact us, we handle the rest. No return shipping on us for valid claims.",
  },
];

const ReturnsPage = () => {
  // * Public business settings.
  const { data: s, isPending } = usePublicSettings();

  // * Declarations
  const [heroImageAvailable, setHeroImageAvailable] = useState(true);

  // * Returns policy and support contact destinations.
  const phone = s?.business_phone || "+234 800 000 0000";
  const email = s?.business_email || "orders@nriju.com";
  const whatsapp = s?.whatsapp_number || phone;

  const instagramUrl = socialProfileHref(s?.instagram_handle, "https://instagram.com");
  const facebookUrl = socialProfileHref(s?.facebook_page, "https://facebook.com");

  const policy = s?.return_policy;

  return (
    <main className="bg-background-soft">
      {/* Hero */}
      <section className="relative bg-text py-16 sm:py-20">
        {heroImageAvailable ? (
          <img
            src={HERO_IMAGE}
            alt=""
            onError={() => setHeroImageAvailable(false)}
            className="absolute inset-0 h-full w-full object-cover object-center"
            aria-hidden="true"
          />
        ) : null}
        <div
          className="absolute inset-0 bg-linear-to-t from-text/95 via-text/55 to-text/25"
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-screen-2xl px-6 sm:px-8 text-center sm:py-24 lg:py-28">
          <span className="inline-block px-3 py-1 bg-primary/20 rounded-full text-xs font-semibold mb-4 tracking-wide uppercase text-on-accent">
            Returns
          </span>
          <h1 className="mt-2 max-w-3xl mx-auto font-heading text-3xl font-bold leading-tight text-on-accent sm:text-5xl">
            Returns & Refunds
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-on-accent/80 text-base sm:text-lg">
            Explore how a food commerce platform could handle returns, replacements and refunds.
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="py-10 px-4 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-screen-2xl">
          <ShowcasePolicyNotice>
            All returns, replacements and refunds described here are demonstration scenarios. No
            goods are shipped or collected, and Paystack test refunds do not return real money.
          </ShowcasePolicyNotice>
          <div className="grid sm:grid-cols-3 gap-6 mb-12">
            {FEATURES.map((c) => {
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

          {/* Return Policy */}
          <div className="account-card sm:p-8">
            <h2 className="font-heading text-2xl font-bold mb-4">Example Return Policy</h2>
            <p className="mb-4 text-sm leading-relaxed text-text-secondary">
              This example policy models a food retailer. It does not offer actual remedies or
              impose deadlines on visitors to the showcase.
            </p>
            {isPending ? (
              <div className="space-y-3">
                {RETURN_STEPS.map((i) => (
                  <div key={i} className="nr-skeleton h-4 w-full" />
                ))}
              </div>
            ) : policy ? (
              <div className="text-text-secondary text-sm leading-relaxed whitespace-pre-line">
                {policy}
              </div>
            ) : (
              <p className="text-text-secondary text-sm leading-relaxed">
                Contact us within 30 minutes of delivery if anything is wrong with your order. For
                cooked items we remake or refund; for packaged items we process refunds on a
                case-by-case basis. We do not accept returns on opened or consumed food.
              </p>
            )}

            <div className="mt-8 pt-6 border-t border-border flex flex-col sm:flex-row gap-4">
              <a
                href={`mailto:${email}`}
                className="flex items-center gap-2 text-sm text-text-secondary nr-hover-text"
              >
                <Mail className="w-4 h-4" /> {email}
              </a>
              <a
                href={phoneHref(phone)}
                className="flex items-center gap-2 text-sm text-text-secondary nr-hover-text"
              >
                <Phone className="w-4 h-4" /> {phone}
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div className="mt-12 overflow-hidden rounded-card border border-border-soft bg-background shadow-sm">
            <div className="p-4 sm:px-5">
              <h2 className="font-heading text-lg font-semibold text-text">Quick Links</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 sm:pt-0 lg:grid-cols-4">
              {QUICK_LINKS.map(({ label, to, icon: Icon, primary }) => (
                <Link
                  key={label}
                  to={to}
                  className={`justify-start gap-3 ${primary ? "btn-primary" : "btn-outline"}`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Social Links */}
      <section className="py-10 px-4 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-screen-2xl">
          <div className="flex gap-3 justify-center">
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              className="btn-outline h-10 min-h-10 w-10 p-0"
            >
              <FaInstagram className="w-4 h-4" />
            </a>
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="btn-outline h-10 min-h-10 w-10 p-0"
            >
              <FaFacebookF className="w-4 h-4" />
            </a>
            <a
              href={whatsappHref(whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp"
              className="btn-outline h-10 min-h-10 w-10 p-0"
            >
              <FaWhatsapp className="w-4 h-4" />
            </a>
          </div>
        </div>
      </section>
    </main>
  );
};

export default ReturnsPage;
