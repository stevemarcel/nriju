import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Banknote,
  CreditCard,
  Smartphone,
  Truck,
  MapPin,
  Clock,
  Package,
  CheckCircle,
  ShoppingCart,
  HelpCircle,
  RotateCcw,
  ChevronRight,
} from "lucide-react";
import { FaInstagram, FaFacebookF, FaWhatsapp } from "react-icons/fa";
import { usePublicSettings } from "../../hooks/usePublicSettings";
import { socialProfileHref, whatsappHref } from "../../utils/contactLinks";
import { formatNaira } from "../../utils/formatMoney";

const HERO_IMAGE = "/assets/delivery/delivery-hero.webp";

const QUICK_LINKS = [
  { label: "Shop", to: "/shop", icon: ShoppingCart, primary: true },
  { label: "Delivery Info", to: "/delivery", icon: Truck },
  { label: "FAQ", to: "/faq", icon: HelpCircle },
  { label: "Returns", to: "/returns", icon: RotateCcw },
];

const DELIVERY_OPTIONS = [
  {
    icon: Truck,
    title: "Own Fleet",
    desc: "Our own drivers handle cooked orders - same day, hot to your door.",
  },
  {
    icon: Package,
    title: "Third-Party",
    desc: "Shelf-stable packaged items can ship wider via our delivery partners.",
  },
  {
    icon: MapPin,
    title: "Pickup",
    desc: "Skip the delivery fee and collect your order fresh from the kitchen.",
  },
];

const PAYMENT_METHODS = [
  { icon: Banknote, label: "Cash" },
  { icon: CreditCard, label: "POS" },
  { icon: Smartphone, label: "Transfer" },
];

const SKELETON_ROWS = [1, 2, 3];

const DeliveryPage = () => {
  // * Public business settings.
  const { data: s, isPending } = usePublicSettings();

  // * Declarations
  const [heroImageAvailable, setHeroImageAvailable] = useState(true);

  // * Configured delivery fees, support hours and offline payment eligibility.
  const ownFee = s?.delivery_fee_own;
  const thirdFee = s?.delivery_fee_thirdparty;
  const deliveryFeeStep = s?.delivery_fee_increment_per_5000;
  const hours = s?.opening_hours || "Mon - Sat, 8am - 8pm";
  const whatsapp = s?.whatsapp_number || s?.business_phone || "+234 800 000 0000";

  const maxOrderKobo = s?.pay_on_delivery_max_order_kobo || 10000000;
  const canPayOnDelivery = s?.pay_on_delivery_enabled !== false;

  // * Social profile destinations.
  const instagramUrl = socialProfileHref(s?.instagram_handle, "https://instagram.com");
  const facebookUrl = socialProfileHref(s?.facebook_page, "https://facebook.com");

  // ---

  // ? Format configured delivery fee.
  const formatFee = (kobo) => (kobo == null || kobo === "" ? "-" : formatNaira(Number(kobo)));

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
            Delivery
          </span>
          <h1 className="mt-2 max-w-3xl mx-auto font-heading text-3xl font-bold leading-tight text-on-accent sm:text-5xl">
            Fast, Reliable Delivery Across Lagos
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-on-accent/80 text-base sm:text-lg">
            We deliver your favorite Nigerian meals hot and straight to your door.
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-screen-2xl px-4 pt-6 sm:px-6">
        <ShowcasePolicyNotice>
          Delivery areas, fees, preparation times, couriers and pickup locations are illustrative.
          You can simulate fulfilment in the app, but no food is prepared, dispatched or collected.
          Do not travel to a listed pickup location for a test order.
        </ShowcasePolicyNotice>
      </div>

      {/* Delivery options */}
      <section className="py-10 px-4 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-screen-2xl">
          {/* Delivery method cards */}
          <div className="grid md:grid-cols-3 gap-6 mb-12">
            {DELIVERY_OPTIONS.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.title} className="account-card text-center">
                  <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-heading font-semibold mb-2">{m.title}</h3>
                  <p className="text-sm text-text-secondary">{m.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="grid lg:grid-cols-2 gap-8">
            {/* Pricing */}
            <div className="account-card sm:p-8">
              <h2 className="font-heading text-2xl font-bold mb-6 flex items-center gap-2">
                <Truck className="w-6 h-6 text-primary" /> Delivery Fees
              </h2>
              {isPending ? (
                <div className="space-y-3">
                  {SKELETON_ROWS.map((i) => (
                    <div key={i} className="h-12 bg-background rounded-lg animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="rounded-lg bg-background p-4 text-sm leading-6 text-text-secondary">
                    Delivery is free below ₦5,000. From ₦5,000 through ₦10,000, the base fee
                    applies. Each additional ₦5,000 band adds {formatFee(deliveryFeeStep)}
                  </p>
                  <div className="flex items-center justify-between p-4 bg-background rounded-lg">
                    <div>
                      <p className="font-medium text-sm">Own-fleet delivery</p>
                      <p className="text-xs text-text-secondary">
                        Base fee, same-day cooked and packaged
                      </p>
                    </div>
                    <span className="font-heading font-bold text-text">{formatFee(ownFee)}</span>
                  </div>
                  <div className="flex items-center justify-between p-4 bg-background rounded-lg">
                    <div>
                      <p className="font-medium text-sm">Third-party delivery</p>
                      <p className="text-xs text-text-secondary">Base fee, packaged items only</p>
                    </div>
                    <span className="font-heading font-bold text-text">{formatFee(thirdFee)}</span>
                  </div>
                  <div className="flex items-center justify-between p-4 bg-background rounded-lg">
                    <div>
                      <p className="font-medium text-sm">Pickup</p>
                      <p className="text-xs text-text-secondary">Collect from our kitchen</p>
                    </div>
                    <span className="font-heading font-bold text-emerald-600">Free</span>
                  </div>
                </div>
              )}
            </div>

            {/* Service info */}
            <div className="space-y-6">
              <div className="account-card sm:p-8">
                <h2 className="font-heading text-2xl font-bold mb-4 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-primary" /> Service Areas
                </h2>
                <p className="text-text-secondary text-sm leading-relaxed mb-4">
                  We deliver across Lagos and surrounding areas. For addresses outside our coverage
                  zone, we'll notify you at checkout and offer pickup as an alternative.
                </p>
                <div className="flex items-center gap-2 text-sm text-text">
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Address lookup at checkout confirms availability before you pay</span>
                </div>
              </div>

              {canPayOnDelivery && (
                <div className="account-card sm:p-8">
                  <h2 className="font-heading text-2xl font-bold mb-4 flex items-center gap-2">
                    <Banknote className="w-5 h-5 text-primary" /> Pay on Delivery
                  </h2>
                  <p className="text-text-secondary text-sm leading-relaxed mb-4">
                    Pay with cash, POS or transfer - your driver will confirm a one-time OTP code
                    before handing over your order. Available on orders up to{" "}
                    {formatFee(maxOrderKobo)}.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {PAYMENT_METHODS.map(({ icon: MethodIcon, label }) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-chip bg-accent-soft px-3 py-1 text-xs font-medium text-text"
                      >
                        <MethodIcon className="h-3.5 w-3.5 text-primary" />
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="account-card sm:p-8">
                <h2 className="font-heading text-2xl font-bold mb-4 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-primary" /> Opening Hours
                </h2>
                <p className="text-text-secondary text-sm leading-relaxed">{hours}</p>
              </div>
            </div>
          </div>

          {/* Social links */}
          <div className="mt-12 flex gap-3 justify-center">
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

      {/* Quick Links */}
      <section className="py-10 px-4 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-screen-2xl">
          <div className="overflow-hidden rounded-card border border-border-soft bg-background shadow-sm">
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
    </main>
  );
};

export default DeliveryPage;
