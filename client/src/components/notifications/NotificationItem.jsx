import { Bell, ChevronRight, CreditCard, Package, ShieldCheck, Star, Tag } from "lucide-react";

// * Icons by notification type.
const TYPE_ICONS = {
  order: Package,
  payment: CreditCard,
  review: Star,
  security: ShieldCheck,
  promo: Tag,
};

// ? Format elapsed time using the largest applicable unit.
const formatRelativeTime = (value) => {
  const timestamp = new Date(value).getTime();
  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];

  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return "just now";
};

const NotificationItem = ({ notification, onSelect, compact = false }) => {
  // * Resolve the notification category and most recent event.
  const Icon = TYPE_ICONS[notification.type] || Bell;
  const occurredAt = notification.lastTriggeredAt || notification.createdAt;

  return (
    <button
      type="button"
      onClick={() => onSelect(notification)}
      className={`group flex w-full gap-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset ${
        compact
          ? `items-start rounded-card border px-3 py-3 nr-hover-border nr-hover-tint ${notification.read ? "border-border-soft bg-background" : "border-primary/20 bg-accent-soft/45"}`
          : `items-start border-b border-border px-4 py-4 last:border-b-0 nr-hover-tint sm:px-5 ${notification.read ? "bg-background" : "bg-accent-soft/45"}`
      }`}
      aria-label={`${notification.read ? "Read" : "Unread"} notification: ${notification.title}`}
    >
      <span
        className={`mt-0.5 flex shrink-0 items-center justify-center h-10 w-10 rounded-xl ${notification.read ? "bg-background-soft text-text-secondary" : "bg-accent-soft text-primary"}`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      {/* Notification title, message and timestamp */}
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 font-heading text-sm font-semibold text-text">
            {notification.title}
          </span>
          {!notification.read && (
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          )}
        </span>
        <span
          className={`mt-1 block text-xs leading-5 text-text-secondary ${compact ? "line-clamp-2" : ""}`}
        >
          {notification.message}
        </span>
        <span className="mt-1.5 block text-[0.6875rem] font-medium text-text-secondary">
          {formatRelativeTime(occurredAt)}
        </span>
      </span>
      {/* Compact navigation indicator */}
      {compact && (
        <ChevronRight
          className="mt-1 h-4 w-4 shrink-0 text-text-secondary transition-colors group-hover:text-primary"
          aria-hidden="true"
        />
      )}
    </button>
  );
};

export default NotificationItem;
