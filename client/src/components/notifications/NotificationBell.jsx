import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import usePageScrollLock from "../../hooks/usePageScrollLock";
import { useAppSelector } from "../../store/store";
import {
  useNotificationActions,
  useNotifications,
  useUnreadNotificationCount,
} from "../../hooks/useNotifications";
import NotificationPanel from "./NotificationPanel";

// * Pointer-leave grace period in milliseconds.
const HOVER_CLOSE_DELAY = 180;
// ? Render the capped unread count.
const CountBadge = ({ count }) =>
  count > 0 ? (
    <span className="nr-count" aria-hidden="true">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

const NotificationBell = () => {
  // * Route context for notification links.
  const navigate = useNavigate();
  const location = useLocation();
  // * Accessible panel identity and competing cart overlay state.
  const panelId = useId();
  const cartOpen = useAppSelector((state) => state.ui.cartDrawerOpen);
  // * Desktop hover/pin mode and mobile dialog state.
  // ! Hover is transient; clicking or keyboard activation pins the dropdown.
  const [desktopMode, setDesktopMode] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [position, setPosition] = useState(null);
  // * Derived visibility and panel positioning references.
  const desktopOpen = desktopMode !== null;
  const desktopRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const mobileDialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const timer = useRef(null);
  // * Unread count, recent notifications and read actions.
  const { data: unread = 0 } = useUnreadNotificationCount(true);
  const { data, isPending, isError, refetch } = useNotifications({ limit: 7 });
  const { markRead, markAllRead } = useNotificationActions();
  const notifications = data?.data || [];

  // * Prevent background scrolling while the mobile dialog is open.
  usePageScrollLock(mobileOpen);

  // ---

  // ? Cancel pending pointer-leave closure when the panel is reused.
  const cancelHoverClose = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
  }, []);

  // ? Close the desktop panel without changing the hover/pin semantics.
  const closeDesktop = useCallback(
    (restoreFocus = false) => {
      cancelHoverClose();
      if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
      setDesktopMode(null);
    },
    [cancelHoverClose],
  );

  // ? Close both panels on navigation or a competing overlay.
  const closeAll = useCallback(() => {
    closeDesktop();
    setMobileOpen(false);
  }, [closeDesktop]);

  // ---

  // * Clear pending hover closure on unmount.
  useEffect(() => () => clearTimeout(timer.current), []);
  // * Close panels after navigation.
  useEffect(() => {
    closeAll();
  }, [location.pathname, location.search, closeAll]);
  // * Close notifications when the cart opens.
  useEffect(() => {
    if (cartOpen) closeAll();
  }, [cartOpen, closeAll]);
  // * Reset panels when crossing the desktop breakpoint.
  useEffect(() => {
    const breakpoint = window.matchMedia("(min-width: 768px)");
    const handleBreakpoint = () => closeAll();
    breakpoint.addEventListener("change", handleBreakpoint);
    return () => breakpoint.removeEventListener("change", handleBreakpoint);
  }, [closeAll]);

  // * Position the desktop panel and update it on scroll or resize.
  // ! Keep it within the trigger wrapper so pointer and focus transitions stay local.
  useLayoutEffect(() => {
    if (!desktopOpen) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) {
        closeDesktop();
        return;
      }
      const width = Math.min(416, window.innerWidth - 24);
      setPosition({
        top: rect.bottom,
        left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
        width,
        maxHeight: Math.max(120, window.innerHeight - rect.bottom - 12),
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [desktopOpen, closeDesktop]);

  // * Dismiss the desktop panel on outside clicks or Escape.
  useEffect(() => {
    if (!desktopOpen) return;
    const outside = (event) => {
      if (!desktopRef.current?.contains(event.target)) closeDesktop();
    };
    const escape = (event) => {
      if (event.key === "Escape")
        closeDesktop(desktopRef.current?.contains(document.activeElement));
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [desktopOpen, closeDesktop]);

  // * Trap mobile dialog focus and restore it on close.
  useEffect(() => {
    if (!mobileOpen) return;
    // ! Restore focus to the trigger associated with this opening, not a later ref.
    const mobileTrigger = mobileTriggerRef.current;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setMobileOpen(false);
      if (event.key !== "Tab") return;
      const focusable = mobileDialogRef.current?.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !mobileDialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !mobileDialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (mobileTrigger?.isConnected && mobileTrigger.getClientRects().length)
        mobileTrigger.focus({ preventScroll: true });
    };
  }, [mobileOpen]);

  // ---

  // ? Mark the selected update as read and follow its link.
  const handleSelect = (notification) => {
    if (!notification.read) markRead.mutate(notification._id);
    closeAll();
    navigate(notification.link || "/account/notifications");
  };
  // ? Open the full notification history.
  const handleViewAll = () => {
    closeAll();
    navigate("/account/notifications");
  };
  // * Shared panel data and handlers for both presentation modes.
  const panelProps = {
    notifications,
    unread,
    loading: isPending,
    error: isError,
    onRetry: () => refetch(),
    onSelect: handleSelect,
    onMarkAll: () => markAllRead.mutate(),
    onViewAll: handleViewAll,
    markingAll: markAllRead.isPending,
  };
  // * Accessible trigger label with unread count.
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";

  return (
    <>
      {/* Desktop notification trigger and dropdown */}
      <div
        ref={desktopRef}
        className="relative hidden md:block"
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse" || cartOpen) return;
          cancelHoverClose();
          setDesktopMode((mode) => mode || "hover");
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          cancelHoverClose();
          timer.current = setTimeout(() => {
            if (!panelRef.current?.contains(document.activeElement))
              setDesktopMode((mode) => (mode === "hover" ? null : mode));
          }, HOVER_CLOSE_DELAY);
        }}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
            closeDesktop();
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          className="header-action inline-flex"
          aria-label={label}
          aria-expanded={desktopOpen}
          aria-controls={desktopOpen ? panelId : undefined}
          onClick={() => {
            cancelHoverClose();
            setDesktopMode((mode) => (mode === "pinned" ? null : "pinned"));
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            cancelHoverClose();
            setDesktopMode("pinned");
            requestAnimationFrame(() => panelRef.current?.querySelector("button")?.focus());
          }}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          <CountBadge count={unread} />
        </button>
        {/* Desktop notification panel */}
        {desktopOpen && (
          <div
            ref={panelRef}
            id={panelId}
            className="fixed z-65 pt-2"
            style={
              position
                ? {
                    top: position.top,
                    left: position.left,
                    width: position.width,
                    visibility: "visible",
                  }
                : { visibility: "hidden" }
            }
          >
            <section
              aria-label="Recent notifications"
              className="flex min-h-0 flex-col overflow-hidden rounded-card border border-border-soft bg-background-soft shadow-xl"
              style={{ maxHeight: position ? position.maxHeight - 8 : undefined }}
            >
              <NotificationPanel {...panelProps} onClose={() => closeDesktop(true)} />
            </section>
          </div>
        )}
      </div>

      {/* Mobile notification trigger */}
      <button
        ref={mobileTriggerRef}
        type="button"
        onClick={() => setMobileOpen(true)}
        className="header-action inline-flex rounded-full md:hidden"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={mobileOpen}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        <CountBadge count={unread} />
      </button>
      {/* Mobile notification dialog */}
      {mobileOpen &&
        createPortal(
          <div className="fixed inset-0 z-100 md:hidden">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <section
              ref={mobileDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${panelId}-mobile-title`}
              className="absolute inset-y-0 right-0 flex h-full w-full max-w-md flex-col overflow-hidden bg-background-soft shadow-2xl outline-none transition-[translate,opacity] duration-300 starting:translate-x-full starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-x-0 motion-reduce:starting:opacity-100 sm:rounded-l-[20px]"
            >
              <NotificationPanel
                {...panelProps}
                mobile
                titleId={`${panelId}-mobile-title`}
                closeButtonRef={closeButtonRef}
                onClose={() => setMobileOpen(false)}
              />
            </section>
          </div>,
          document.body,
        )}
    </>
  );
};

export default NotificationBell;
