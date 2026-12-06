import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

// ? Check whether a trigger intersects the viewport and its clipping ancestors.
const isElementVisible = (element) => {
  if (!element) return false;

  const rect = element.getBoundingClientRect();

  // Start with the browser viewport.
  let clip = {
    top: 0,
    left: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };

  // ! Each clipping ancestor reduces the visible bounds.
  let parent = element.parentElement;

  while (parent && parent !== document.body) {
    const style = window.getComputedStyle(parent);
    const parentRect = parent.getBoundingClientRect();

    const clipsX = ["auto", "scroll", "hidden", "clip"].includes(style.overflowX);

    const clipsY = ["auto", "scroll", "hidden", "clip"].includes(style.overflowY);

    if (clipsX) {
      clip.left = Math.max(clip.left, parentRect.left);
      clip.right = Math.min(clip.right, parentRect.right);
    }

    if (clipsY) {
      clip.top = Math.max(clip.top, parentRect.top);
      clip.bottom = Math.min(clip.bottom, parentRect.bottom);
    }

    parent = parent.parentElement;
  }

  // Return false when the trigger is completely outside
  // any of its clipping boundaries.
  return (
    rect.bottom > clip.top &&
    rect.top < clip.bottom &&
    rect.right > clip.left &&
    rect.left < clip.right
  );
};

const Dropdown = ({
  trigger,
  color = "primary",
  open: controlledOpen,
  onOpenChange,
  children,
  menuClassName = "",
  align = "left",
  fullWidth = false,
  noChevron = false,
  noBorder = false,
  direction = "down",
  portal = false,
  openOnHover = true,
  triggerClassName = "",
  triggerId,
  ariaLabel,
  disabled = false,
  menuRole,
}) => {
  // * Uncontrolled visibility and portal coordinates.
  const [internalOpen, setInternalOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);

  // * Trigger, wrapper and menu references.
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const portalRef = useRef(null);

  // * Resolve visibility for controlled and uncontrolled use.
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  // ---

  // ? Keep controlled and uncontrolled updates consistent for event listeners.
  const setOpen = useCallback(
    (next) => {
      const value = typeof next === "function" ? next(open) : next;

      if (isControlled) {
        onOpenChange?.(value);
      } else {
        setInternalOpen(value);
      }
    },
    [isControlled, onOpenChange, open],
  );

  // * Close when clicking outside both the trigger and portaled menu.
  useEffect(() => {
    if (!open) return;

    const handleClick = (e) => {
      const clickedTrigger = wrapperRef.current?.contains(e.target);
      const clickedMenu = portalRef.current?.contains(e.target);

      if (!clickedTrigger && !clickedMenu) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClick);

    return () => {
      document.removeEventListener("mousedown", handleClick);
    };
  }, [open, portal, setOpen]);

  // * Position the portaled menu relative to its trigger.
  useLayoutEffect(() => {
    if (!portal || !open) {
      setMenuPosition(null);
      return;
    }

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      const menuEl = menuRef.current;

      if (!triggerEl || !menuEl) return;

      // ! Close rather than leave a floating menu without a visible trigger.
      if (!isElementVisible(triggerEl)) {
        setMenuPosition(null);
        setOpen(false);
        return;
      }

      const triggerRect = triggerEl.getBoundingClientRect();
      const menuRect = menuEl.getBoundingClientRect();

      const gap = 6;
      const menuWidth = Math.max(menuRect.width, triggerRect.width);

      const shouldOpenUp =
        direction === "up" ||
        (direction === "down" &&
          window.innerHeight - triggerRect.bottom < menuRect.height + gap &&
          triggerRect.top > menuRect.height + gap);

      const top = shouldOpenUp ? triggerRect.top - menuRect.height - gap : triggerRect.bottom;

      const left = align === "right" ? triggerRect.right - menuWidth : triggerRect.left;

      setMenuPosition({
        top: Math.max(8, Math.min(top, window.innerHeight - menuRect.height - 8)),
        left: Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8)),
        triggerWidth: triggerRect.width,
        openUp: shouldOpenUp,
      });
    };

    updatePosition();

    // ! Capture scroll events from nested containers as well as the page.
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    let observer;

    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updatePosition);

      if (triggerRef.current) observer.observe(triggerRef.current);
      if (menuRef.current) observer.observe(menuRef.current);
    }

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      observer?.disconnect();
    };
  }, [portal, open, direction, align, fullWidth, setOpen]);

  // * Trigger presentation using the established semantic hover roles.
  const triggerClass =
    color === "header"
      ? "header-action"
      : color === "surface"
        ? `bg-surface nr-hover-tint ${noBorder ? "" : "border border-border"}`
        : color === "table"
          ? `bg-transparent nr-hover-warning text-text-secondary nr-hover-warning-text ${noBorder ? "" : "border border-border"}`
          : color === "muted"
            ? `bg-primary/5 nr-hover-tint ${noBorder ? "" : "border border-border"}`
            : "bg-primary text-white nr-hover-primary";

  // * Shared menu content for inline and portaled rendering.
  const menu = (
    <div
      ref={portal ? menuRef : null}
      role={menuRole}
      onClick={() => setOpen(false)}
      className={`${
        portal ? "w-max" : "absolute z-50 w-full"
      } bg-surface rounded-xl shadow-soft border border-border py-1 overflow-hidden transition-opacity duration-150 ${
        portal ? "" : open ? "opacity-100 visible" : "opacity-0 invisible"
      } ${!portal ? "group-hover:opacity-100 group-hover:visible" : ""} ${menuClassName} ${
        !portal && direction === "down" ? "top-full left-0 mt-0.5" : ""
      } ${
        !portal && direction === "up" ? "bottom-full left-0 mb-0.5" : ""
      } ${!portal && align === "right" ? "right-0 left-auto" : ""}`}
      style={
        portal
          ? {
              minWidth: menuPosition?.triggerWidth,
              width: fullWidth ? menuPosition?.triggerWidth : undefined,
            }
          : undefined
      }
    >
      {children}
    </div>
  );

  return (
    <div
      ref={wrapperRef}
      onMouseEnter={portal && openOnHover && !disabled ? () => setOpen(true) : undefined}
      onMouseLeave={
        portal && openOnHover
          ? (e) => {
              if (!portalRef.current?.contains(e.relatedTarget)) {
                setOpen(false);
              }
            }
          : undefined
      }
      className={`relative group ${
        fullWidth ? "w-full block" : "inline-flex"
      } ${align === "right" ? "flex-row-reverse" : ""}`}
    >
      {/* Dropdown trigger */}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup={menuRole || "menu"}
        aria-expanded={!disabled && open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-0.5 px-3 py-2 rounded-lg ${color === "table" ? "text-xs" : "text-sm"} font-medium transition-colors text-left ${triggerClass} ${
          fullWidth ? "w-full justify-start" : ""
        } disabled:cursor-not-allowed disabled:opacity-60 ${triggerClassName}`}
      >
        {trigger}

        {!noChevron && (
          <ChevronDown
            className={`w-4 h-4 opacity-70 transition-transform ml-auto ${
              open ? "rotate-180" : ""
            }`}
          />
        )}
      </button>

      {/* Original hover bridge for non-portaled dropdowns */}
      {!portal && !disabled && (
        <div
          className={`absolute left-0 w-full h-1.5 ${
            direction === "down" ? "top-full" : "bottom-full"
          }`}
        />
      )}

      {/* Inline menu */}
      {!portal && !disabled && menu}

      {/* Render the menu outside the scrollable table */}
      {portal &&
        !disabled &&
        open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={portalRef}
            onMouseEnter={openOnHover ? () => setOpen(true) : undefined}
            onMouseLeave={
              openOnHover
                ? (e) => {
                    if (!wrapperRef.current?.contains(e.relatedTarget)) {
                      setOpen(false);
                    }
                  }
                : undefined
            }
            className="fixed z-9999"
            style={{
              top: menuPosition?.top ?? 0,
              left: menuPosition?.left ?? 0,
              paddingTop: menuPosition?.openUp ? 0 : 6,
              paddingBottom: menuPosition?.openUp ? 6 : 0,
              visibility: menuPosition ? "visible" : "hidden",
            }}
          >
            {menu}
          </div>,
          document.body,
        )}
    </div>
  );
};

export default Dropdown;
