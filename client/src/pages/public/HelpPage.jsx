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
    description: "Understand delivery options and fees.",
    to: "/delivery",
  },
  {
    icon: MapPin,
    title: "Pickup & collection",
    description: "Find information about collecting your order.",
    to: "/delivery",
  },
  {
    icon: RotateCcw,
    title: "Returns & refunds",
    description: "Understand when and how you can request a return.",
    to: "/returns",
  },
  {
    icon: ShieldCheck,
    title: "Account access & recovery",
    description: "Lost access to your registered email? Request secure account recovery.",
    to: "/account-recovery",
  },
  {
    icon: ShieldCheck,
    title: "Account & security",
    description: "Manage your sign-in and password settings.",
    to: "/account/change-password",
  },
  {
    icon: BookOpen,
    title: "Frequently asked questions",
    description: "Find answers to common shopping questions.",
    to: "/faq",
  },
];
const HelpPage = () => (
  <div className="bg-background-soft px-4 py-8 sm:px-6 sm:py-12">
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="overflow-hidden rounded-card border border-primary/15 bg-background p-6 shadow-sm sm:p-10">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-primary">
          <HeartHandshake className="h-7 w-7" />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-primary">Nriju support</p>
        <h1 className="mt-2 font-heading text-3xl font-bold sm:text-4xl">How can we help?</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-text-secondary">
          Find the right information for your order, delivery or account. If you need personal
          assistance, get in touch with our team.
        </p>
        <Link to="/contact" className="btn-primary mt-5">
          Contact support <ChevronRight className="h-4 w-4" />
        </Link>
      </header>
      <section aria-label="Help topics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {HELP_TOPICS.map(({ icon: Icon, title, description, to }) => (
          <Link
            key={title}
            to={to}
            className="group flex flex-col rounded-card border border-border-soft bg-background p-5 shadow-sm transition-colors hover:border-primary/35 nr-focus"
          >
            <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-primary">
              <Icon className="h-5 w-5" />
            </span>
            <h2 className="font-heading text-lg font-bold">{title}</h2>
            <p className="mb-4 mt-2 flex-1 text-sm leading-6 text-text-secondary">{description}</p>
            <span className="flex items-center gap-1 text-sm font-semibold text-primary">
              Explore <ChevronRight className="h-4 w-4" />
            </span>
          </Link>
        ))}
      </section>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-border-soft bg-background p-6 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
            <Mail className="h-5 w-5 text-primary" /> Still need help?
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            Contact our team with your order reference if you have one.
          </p>
        </div>
        <Link to="/contact" className="btn-outline">
          Get in touch <ChevronRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  </div>
);
export default HelpPage;
