import { useState } from "react";
import { Bell, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import NotificationItem from "../../components/notifications/NotificationItem";
import AccountShell, { AccountPageHeader } from "../../components/account/AccountShell";
import {
  useNotificationActions,
  useNotifications,
  useUnreadNotificationCount,
} from "../../hooks/useNotifications";

const NOTIFICATION_SKELETON_ITEMS = [0, 1, 2, 3];

const NotificationsPage = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [params, setParams] = useSearchParams();
  const unreadOnly = params.get("unread") === "1";
  const setUnreadOnly = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set("unread", "1");
    else next.delete("unread");
    setParams(next, { replace: true });
  };
  const { data, isPending, isError, refetch } = useNotifications({
    page,
    limit: 20,
    unreadOnly,
  });
  const {
    data: unread = 0,
    isError: unreadError,
    isPending: unreadPending,
  } = useUnreadNotificationCount();
  const { markRead, markAllRead } = useNotificationActions();
  const notifications = data?.data || [];
  const total = data?.meta?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const notificationFilters = [
    { label: "All", value: false },
    { label: `Unread${unread ? ` (${unread})` : ""}`, value: true },
  ];

  const selectFilter = (value) => {
    setUnreadOnly(value);
    setPage(1);
  };

  const handleSelect = (notification) => {
    if (!notification.read) markRead.mutate(notification._id);
    navigate(notification.link || "/account/notifications");
  };

  return (
    <AccountShell>
      <AccountPageHeader
        icon={Bell}
        title="Notifications"
        description="Order updates, review reminders and account messages in one place."
        actions={
          unread > 0 && (
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="btn-outline"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              {markAllRead.isPending ? "Marking…" : "Mark all read"}
            </button>
          )
        }
      >
        <p className="mt-3 text-xs font-semibold text-primary">
          {unreadPending ? (
            <span
              className="nr-skeleton h-4 w-32"
              role="status"
              aria-label="Loading unread updates"
            />
          ) : unreadError ? (
            "Unread count unavailable"
          ) : unread ? (
            `${unread} unread ${unread === 1 ? "update" : "updates"}`
          ) : (
            "You're all caught up"
          )}
        </p>
      </AccountPageHeader>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Notification filters">
        {notificationFilters.map((filter) => (
          <button
            key={filter.label}
            type="button"
            onClick={() => selectFilter(filter.value)}
            aria-pressed={unreadOnly === filter.value}
            className={`min-h-10 rounded-full border px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
              unreadOnly === filter.value
                ? "border-primary bg-primary text-on-accent"
                : "border-border bg-surface text-text-secondary hover:border-primary hover:text-primary"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <section
        className="mt-4 overflow-hidden rounded-card border border-border-soft bg-background shadow-sm"
        aria-live="polite"
      >
        {isPending ? (
          <div className="space-y-2 p-4" aria-label="Loading notifications">
            {NOTIFICATION_SKELETON_ITEMS.map((item) => (
              <div
                key={item}
                className="flex gap-3 border-b border-border-soft px-1 py-4 last:border-0"
              >
                <div className="nr-skeleton h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2 pt-1">
                  <div className="nr-skeleton block h-3 w-2/5" />
                  <div className="nr-skeleton block h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="px-6 py-14 text-center">
            <p className="font-heading font-semibold text-text">
              Notifications could not be loaded.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-4 min-h-10 rounded-button px-4 text-sm font-semibold text-primary hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-primary"
            >
              Try again
            </button>
          </div>
        ) : notifications.length ? (
          notifications.map((notification) => (
            <NotificationItem
              key={notification._id}
              notification={notification}
              onSelect={handleSelect}
            />
          ))
        ) : (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-primary">
              <Bell className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-heading text-lg font-semibold text-text">
              {unreadOnly ? "No unread notifications" : "No notifications yet"}
            </h2>
            <p className="mt-1 max-w-sm text-sm leading-6 text-text-secondary">
              {unreadOnly
                ? "You have read everything. New updates will appear here."
                : "Order updates and useful account messages will appear here."}
            </p>
          </div>
        )}
      </section>

      {totalPages > 1 && (
        <nav className="mt-5 flex items-center justify-between" aria-label="Notification pages">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page === 1}
            className="inline-flex min-h-10 items-center gap-1 rounded-button border border-border bg-surface px-3 text-sm font-semibold text-text outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>
          <span className="text-xs font-medium text-text-secondary">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page === totalPages}
            className="inline-flex min-h-10 items-center gap-1 rounded-button border border-border bg-surface px-3 text-sm font-semibold text-text outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </AccountShell>
  );
};

export default NotificationsPage;
