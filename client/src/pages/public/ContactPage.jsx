import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  ChevronRight,
  ShoppingCart,
  Truck,
  HelpCircle,
  RotateCcw,
} from "lucide-react";
import { FaInstagram, FaFacebookF, FaWhatsapp } from "react-icons/fa";
import { usePublicSettings } from "../../hooks/usePublicSettings";
import { phoneHref, socialProfileHref, whatsappHref } from "../../utils/contactLinks";

// * Declarations
const HERO_IMAGE = "/assets/contact/contact-hero.webp";

const QUICK_LINKS = [
  { label: "Shop", to: "/shop", icon: ShoppingCart, primary: true },
  { label: "Delivery Info", to: "/delivery", icon: Truck },
  { label: "FAQ", to: "/faq", icon: HelpCircle },
  { label: "Returns", to: "/returns", icon: RotateCcw },
];

const ContactPage = () => {
  // * Public business settings.
  const { data: s } = usePublicSettings();

  // * Declarations
  const [heroImageAvailable, setHeroImageAvailable] = useState(true);

  // * Published contact details, social links and map destinations.
  const phone = s?.business_phone || "+234 800 000 0000";
  const email = s?.business_email || "orders@nriju.com";
  const address = s?.business_address || "Lagos, Nigeria";
  const hours = s?.opening_hours || "Mon - Sat, 8am - 8pm";
  const whatsapp = s?.whatsapp_number || phone;
  const instagramUrl = socialProfileHref(s?.instagram_handle, "https://instagram.com");
  const facebookUrl = socialProfileHref(s?.facebook_page, "https://facebook.com");

  const mapQuery = encodeURIComponent(address);
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  const mapEmbedUrl = `https://maps.google.com/maps?q=${mapQuery}&z=15&output=embed`;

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
            Get in Touch
          </span>
          <h1 className="mt-2 max-w-3xl mx-auto font-heading text-3xl font-bold leading-tight text-on-accent sm:text-5xl">
            We'd Love to Hear From You
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-on-accent/80 text-base sm:text-lg">
            Example business contact information and support for the portfolio demonstration.
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-screen-2xl px-4 pt-6 sm:px-6">
        <ShowcasePolicyNotice>
          The business contact details, location and opening hours below illustrate a fictional
          storefront. Do not use them to place orders or visit a kitchen. For technical feedback or
          privacy requests, use the project maintainer contact.
        </ShowcasePolicyNotice>
        <a href="mailto:just.stevemarcel@gmail.com" className="btn-outline mb-4">
          Contact the project maintainer
        </a>
      </div>

      {/* Contact channels and map */}
      <section className="py-10 px-4 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-screen-2xl">
          <div className="grid lg:grid-cols-2 gap-12">
            {/* Contact details */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary mb-4">
                Find Us
              </p>
              <h2 className="font-heading text-3xl font-bold leading-tight mb-6">
                Visit our kitchen
              </h2>
              <div className="space-y-5">
                <div className="flex items-start gap-4 rounded-xl border border-border-soft bg-background p-4 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">Visit Us</h3>
                    <p className="text-text-secondary text-sm">{address}</p>
                  </div>
                </div>
                <div className="flex items-start gap-4 rounded-xl border border-border-soft bg-background p-4 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">Call us</h3>
                    <a
                      href={phoneHref(phone)}
                      className="text-text-secondary text-sm nr-hover-text"
                    >
                      {phone}
                    </a>
                  </div>
                </div>
                <div className="flex items-start gap-4 rounded-xl border border-border-soft bg-background p-4 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                    <FaWhatsapp className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">WhatsApp</h3>
                    <a
                      href={whatsappHref(whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-text-secondary text-sm nr-hover-text"
                    >
                      {whatsapp}
                    </a>
                  </div>
                </div>
                <div className="flex items-start gap-4 rounded-xl border border-border-soft bg-background p-4 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">Email</h3>
                    <a
                      href={`mailto:${email}`}
                      className="text-text-secondary text-sm nr-hover-text"
                    >
                      {email}
                    </a>
                  </div>
                </div>
                <div className="flex items-start gap-4 rounded-xl border border-border-soft bg-background p-4 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">Opening Hours</h3>
                    <p className="text-text-secondary text-sm">{hours}</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-8">
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="w-10 h-10 rounded-full text-primary bg-surface border border-border flex items-center justify-center nr-hover-border transition-colors"
                >
                  <FaInstagram className="w-4 h-4" />
                </a>
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="w-10 h-10 rounded-full text-primary bg-surface border border-border flex items-center justify-center nr-hover-border transition-colors"
                >
                  <FaFacebookF className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Map */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary mb-4">
                Our Location
              </p>
              <h2 className="font-heading text-3xl font-bold leading-tight mb-6">
                Find us on the map
              </h2>
              <div className="relative overflow-hidden rounded-2xl border border-border">
                <iframe
                  title="Nriju location on Google Maps"
                  src={mapEmbedUrl}
                  loading="lazy"
                  className="h-80 w-full border-0"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open location in Google Maps"
                  className="absolute inset-0 flex items-end justify-center p-4"
                >
                  <span className="btn-primary">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    Open in Google Maps
                  </span>
                </a>
              </div>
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
    </main>
  );
};

export default ContactPage;
