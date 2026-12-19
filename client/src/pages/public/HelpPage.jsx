import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";
import { Link } from "react-router-dom";
import {
  BookOpen,
  ChevronRight,
  HeartHandshake,
  Mail,
  MapPin,
  Package,
  RotateCcw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import {
  PublicCard,
  PublicPageShell,
  PublicSectionTitle,
} from "../../components/public/PublicPageShell";

const HELP_TOPICS = [
  {
    icon: Package,
    title: "Orders & tracking",
    description: "Find order updates, collection codes and purchase history.",
    to: "/account/orders",
  },
  {
    icon: Truck,
    title: "Delivery information",
    description: "Understand delivery options, timelines and fees.",
    to: "/delivery",
  },
  {
    icon: MapPin,
    title: "Pickup & collection",
    description: "See how collection codes and pickup locations work.",
    to: "/delivery",
  },
  {
    icon: RotateCcw,
    title: "Returns & refunds",
    description: "Read the policy for remakes, returns and refunds.",
    to: "/returns",
  },
  {
    icon: ShieldCheck,
    title: "Account recovery",
    description: "Recover access if you can no longer use your original email.",
    to: "/account-recovery",
  },
  {
    icon: ShieldCheck,
    title: "Account & security",
    description: "Manage sign-in security, email changes and password updates.",
    to: "/account/change-password",
  },
  {
    icon: BookOpen,
    title: "Frequently asked questions",
    description: "Browse quick answers to the most common customer questions.",
    to: "/faq",
  },
];

export default function HelpPage() {
  return (
    <PublicPageShell
      eyebrow="Nriju support"
      title="How can we help?"
      description="Find the right guidance for orders, delivery, pickup, returns and secure account access."
      image="/assets/contact/contact-hero.webp"
      actions={
        <>
          <Link to="/contact" className="btn-primary">
            Contact support <ChevronRight className="h-4 w-4" />
          </Link>
          <Link to="/faq" className="btn-outline">
            Browse FAQ
          </Link>
        </>
      }
    >
      <ShowcasePolicyNotice>
        This help centre describes simulated shopping and fulfilment workflows. Account access,
        security notifications and technical support concern the actual demonstration. Never share
        passwords, one-time codes or real payment credentials.
      </ShowcasePolicyNotice>
      {/* Help topics heading */}
      <PublicSectionTitle
        eyebrow="Support topics"
        title="Choose the help you need"
        description="Each route takes you directly to the most relevant information or next action."
      />
      {/* Help topic cards */}
      <section aria-label="Help topics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {HELP_TOPICS.map(({ icon: Icon, title, description, to }) => (
          <Link key={title} to={to} className="nr-focus">
            <PublicCard className="group h-full transition-colors nr-hover-border">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-primary">
                <Icon className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-heading text-lg font-bold text-text">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-text-secondary">{description}</p>
              <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                Open topic{" "}
                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </PublicCard>
          </Link>
        ))}
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        {/* Personal assistance */}
        <PublicCard>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-primary">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-heading text-xl font-bold text-text">
                Need personal assistance?
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Our team can help with order issues, returns and account security concerns.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/contact" className="btn-primary">
              Contact us
            </Link>
            <Link to="/account-recovery" className="btn-outline">
              Start recovery
            </Link>
          </div>
        </PublicCard>

        {/* Quick contact channels */}
        <PublicCard>
          <h2 className="font-heading text-xl font-bold text-text">Quick channels</h2>
          <div className="mt-4 space-y-3 text-sm text-text-secondary">
            <div className="flex items-center gap-3 rounded-xl bg-background-soft p-3">
              <Mail className="h-4 w-4 text-primary" /> Support by email and receipts by inbox
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-background-soft p-3">
              <MapPin className="h-4 w-4 text-primary" /> Pickup and location guidance
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-background-soft p-3">
              <ShieldCheck className="h-4 w-4 text-primary" /> Secure identity and recovery support
            </div>
          </div>
        </PublicCard>
      </section>
    </PublicPageShell>
  );
}
