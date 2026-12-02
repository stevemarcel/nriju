import { Bell, CheckCheck, ChevronRight, CircleAlert, RefreshCw, X } from "lucide-react";
import NotificationItem from "./NotificationItem";

// * Stable keys for the loading placeholders.
const SKELETON_ITEMS = [0, 1, 2];

const NotificationPanel = ({
  notifications = [],
  unread = 0,
  loading,
  error,
  onRetry,
  onSelect,
  onMarkAll,
  onViewAll,
  markingAll,
  mobile = false,
  onClose,
  titleId,
  closeButtonRef,
}) => (
  <div
    className={`flex min-h-0 flex-col overflow-hidden bg-background-soft ${mobile ? "h-full" : "max-h-[inherit]"}`}
  >
    {/* Panel heading and unread summary */}
    <header
      className={`relative shrink-0 overflow-hidden bg-primary px-4 pb-4 text-on-accent ${mobile ? "pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6" : "pt-4"}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-28 border-white/5"
      />
      <div className="relative flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
          <Bell className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="font-heading text-xl font-bold leading-tight tracking-tight">
            Notifications
          </h2>
          <p className="mt-1 text-xs text-on-accent/85" aria-live="polite">
            {loading
              ? "Loading updates…"
              : error && !notifications.length
                ? "Updates unavailable"
                : unread
                  ? `${unread} unread notification${unread === 1 ? "" : "s"}`
                  : "You're all caught up"}
          </p>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close notifications"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-on-accent transition-colors nr-hover-inverse focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </header>

    {/* Recent updates and mark-all action */}
    <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h3 className="text-xs font-bold uppercase tracking-widest text-text-secondary">
        Recent updates
      </h3>
      {(unread > 0 || markingAll) && (
        <button
          type="button"
          onClick={onMarkAll}
          disabled={markingAll || unread === 0}
          className="btn-outline min-h-9 gap-1.5 px-2.5 py-1.5 text-xs"
        >
          {markingAll ? (
            <RefreshCw
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
          )}
          {markingAll ? "Marking…" : "Mark all read"}
        </button>
      )}
    </div>

    {/* Scrollable list with loading, error and empty states */}
    <div
      className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 ${mobile ? "" : "max-h-[min(24rem,48dvh)]"}`}
    >
      {loading ? (
        <div className="space-y-2" aria-label="Loading notifications" aria-busy="true">
          {SKELETON_ITEMS.map((item) => (
            <div
              key={item}
              className="flex gap-3 rounded-card border border-border-soft bg-background p-3"
            >
              <span className="nr-skeleton h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <span className="nr-skeleton h-3 w-2/3" />
                <span className="nr-skeleton h-3 w-full" />
                <span className="nr-skeleton h-2 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : error && !notifications.length ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-3 py-6 text-center">
          <CircleAlert className="h-9 w-9 text-primary" aria-hidden="true" />
          <h3 className="font-heading font-bold text-text">Couldn't load notifications</h3>
          <p className="text-sm text-text-secondary">Please check your connection and try again.</p>
          <button type="button" className="btn-outline w-full sm:w-auto" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
          </button>
        </div>
      ) : notifications.length ? (
        <ul className="space-y-2">
          {notifications.map((notification) => (
            <li key={notification._id}>
              <NotificationItem notification={notification} onSelect={onSelect} compact />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex min-h-52 flex-col items-center justify-center px-3 py-6 text-center">
          <span className="relative mb-4 flex h-20 w-20 items-center justify-center rounded-full border border-primary/15 bg-accent-soft text-primary">
            <span
              className="absolute inset-2 rounded-full border border-primary/10"
              aria-hidden="true"
            />
            <Bell className="relative h-8 w-8" aria-hidden="true" />
          </span>
          <h3 className="font-heading text-lg font-bold text-text">No notifications yet</h3>
          <p className="mt-2 max-w-64 text-sm leading-6 text-text-secondary">
            Order updates and useful account messages will appear here.
          </p>
        </div>
      )}
    </div>

    {/* Full notification history */}
    <footer
      className={`shrink-0 border-t border-border-soft bg-background px-4 pt-3 ${mobile ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-3"}`}
    >
      <button type="button" onClick={onViewAll} className="btn-primary w-full">
        <span>View all notifications</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </footer>
  </div>
);

export default NotificationPanel;
