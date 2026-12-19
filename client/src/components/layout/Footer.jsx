import { Link } from "react-router-dom";
import { Phone, MapPin, Clock } from "lucide-react";
import { FaInstagram, FaFacebookF, FaWhatsapp } from "react-icons/fa";
import { usePublicSettings } from "../../hooks/usePublicSettings";
import { phoneHref, socialProfileHref, whatsappHref } from "../../utils/contactLinks";

const Footer = () => {
  // * Public settings (business info, social handles, etc.)
  const { data: settings } = usePublicSettings();

  // * Contact information from settings with defaults
  const phone = settings?.business_phone || "+234 800 000 0000";
  const whatsapp = settings?.whatsapp_number || phone;
  const address = settings?.business_address || "Lagos, Nigeria";
  const hours = settings?.opening_hours || "Mon - Sat, 8am - 8pm";

  // * Social media URLs from settings (defaults to base URLs)
  const instagramUrl = socialProfileHref(settings?.instagram_handle, "https://instagram.com");
  const facebookUrl = socialProfileHref(settings?.facebook_page, "https://facebook.com");

  return (
    <footer className="bg-text pb-[calc(5rem+env(safe-area-inset-bottom))] text-white/90 md:pb-0">
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div>
            <div className="flex items-center mb-4">
              <img
                src="/assets/logos/nriju-logo-light.png"
                alt="Nriju"
                className="w-40 h-full object-contain"
              />
            </div>
            <p className="text-white/75 text-sm">
              Fresh Nigerian meals, soups, swallows, proteins and snacks - delivered or ready for
              pickup.
            </p>
          </div>

          {/* Quick links */}
          <div>
            <h4 className="font-heading font-semibold mb-4">Quick Links</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/" className="nr-hover-yellow-text transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/shop" className="nr-hover-yellow-text transition-colors">
                  Shop
                </Link>
              </li>
              <li>
                <Link
                  to="/shop?category=soups-stews"
                  className="nr-hover-yellow-text transition-colors"
                >
                  Soups & Stews
                </Link>
              </li>
              <li>
                <Link
                  to="/shop?category=swallows"
                  className="nr-hover-yellow-text transition-colors"
                >
                  Swallows
                </Link>
              </li>
              <li>
                <Link
                  to="/shop?category=proteins"
                  className="nr-hover-yellow-text transition-colors"
                >
                  Proteins
                </Link>
              </li>
            </ul>
          </div>

          {/* Info */}
          <div>
            <h4 className="font-heading font-semibold mb-4">Information</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/delivery" className="nr-hover-yellow-text transition-colors">
                  Delivery Info
                </Link>
              </li>
              <li>
                <Link to="/returns" className="nr-hover-yellow-text transition-colors">
                  Returns
                </Link>
              </li>
              <li>
                <Link to="/faq" className="nr-hover-yellow-text transition-colors">
                  FAQ
                </Link>
              </li>
              <li>
                <Link to="/contact" className="nr-hover-yellow-text transition-colors">
                  Contact
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="nr-hover-yellow-text transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="nr-hover-yellow-text transition-colors">
                  Terms & Conditions
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="font-heading font-semibold mb-4">Example business details</h4>
            <p className="mb-3 text-xs text-white/75">
              Illustrative contact details and hours, not an operating store.
            </p>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-secondary" />
                <span className="text-white/80">{address}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="w-4 h-4 shrink-0 text-secondary" />
                <a href={phoneHref(phone)} className="text-white/80 nr-hover-yellow-text">
                  {phone}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <FaWhatsapp className="w-4 h-4 shrink-0 text-secondary" />
                <a
                  href={whatsappHref(whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white/80 nr-hover-yellow-text"
                >
                  {whatsapp}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0 text-secondary" />
                <span className="text-white/80">{hours}</span>
              </li>
            </ul>
            {/* Social links */}
            <div className="flex gap-3 mt-4">
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center nr-hover-yellow nr-hover-ink nr-focus transition-colors"
              >
                <FaInstagram className="w-4 h-4" />
              </a>
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center nr-hover-yellow nr-hover-ink nr-focus transition-colors"
              >
                <FaFacebookF className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>

        {/* Copyright */}
        <div className="border-t border-white/10 mt-8 pt-6 text-center text-xs text-white/75">
          <p>© 2026 Nriju. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
