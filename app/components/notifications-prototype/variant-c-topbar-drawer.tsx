/**
 * PROTOTYPE VARIANT C — Top Header Bar + Slide-Over Drawer (+ /notifications archive)
 *
 * - Entry point: Thin h-14 top utility bar above <main> (aligned with Sidebar header),
 *   bell button + badge in top-right corner; Sidebar itself is untouched
 * - Open mode: Right-side Slide-Over Sheet (Radix Dialog) + "View all" link to /notifications archive
 * - Item anatomy: Dense hairline rows — far-left unread dot, concise headline + multi-hat context pill
 *   ("Admin · Refunds", "Team Licence", "Course Q&A"), 1-line preview, far-right short timestamp & chevron
 * - Role handling: Unified dense list with explicit hat/context pills for multi-hat clarity
 */

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Link, useLocation } from "react-router";
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Inbox,
  X,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  formatUnreadBadge,
  useNotificationsPrototype,
} from "./context";
import { ROLE_LABELS, type PrototypeNotification } from "./fixtures";

function deriveBreadcrumb(pathname: string): string {
  if (pathname.startsWith("/dashboard")) return "Dashboard";
  if (pathname.startsWith("/courses")) return "Courses";
  if (pathname.startsWith("/instructor/questions")) return "Instructor · Questions";
  if (pathname.startsWith("/instructor/analytics")) return "Instructor · Analytics";
  if (pathname.startsWith("/instructor")) return "Instructor";
  if (pathname.startsWith("/admin/refunds")) return "Admin · Refund Requests";
  if (pathname.startsWith("/admin/users")) return "Admin · Users";
  if (pathname.startsWith("/admin/courses")) return "Admin · Courses";
  if (pathname.startsWith("/admin/categories")) return "Admin · Categories";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/team")) return "Team";
  if (pathname.startsWith("/notifications")) return "Notifications";
  return "Cadence";
}

function DenseNotificationRow({
  item,
  onSelect,
}: {
  item: PrototypeNotification;
  onSelect: (item: PrototypeNotification) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={cn(
        "group flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/60",
        !item.read && "bg-accent/25"
      )}
    >
      {/* Far-left unread dot */}
      <span
        aria-label={item.read ? "Read" : "Unread"}
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          !item.read ? "bg-primary" : "bg-transparent"
        )}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p
            className={cn(
              "text-[13px] leading-snug",
              !item.read
                ? "font-medium text-foreground"
                : "font-normal text-muted-foreground"
            )}
          >
            {item.title}
          </p>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {item.shortTime}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-2">
          {item.hatTag && (
            <span className="shrink-0 rounded border border-border bg-secondary/70 px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
              {item.hatTag}
            </span>
          )}
          {item.preview && (
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
              {item.preview}
            </p>
          )}
        </div>
      </div>

      <ChevronRight className="mt-1 size-3.5 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
    </button>
  );
}

export function VariantCTopBar() {
  const {
    notifications,
    unreadCount,
    effectiveRole,
    markAllAsRead,
    openNotification,
    buildHrefWithVariant,
  } = useNotificationsPrototype();
  const location = useLocation();
  const [open, setOpen] = React.useState(false);
  const [unreadOnly, setUnreadOnly] = React.useState(false);

  const visibleItems = React.useMemo(
    () => (unreadOnly ? notifications.filter((n) => !n.read) : notifications),
    [notifications, unreadOnly]
  );

  function handleSelect(item: PrototypeNotification) {
    setOpen(false);
    openNotification(item);
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/95 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium text-foreground">
          {deriveBreadcrumb(location.pathname)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Trigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={
                unreadCount > 0
                  ? `Notifications (${unreadCount} unread)`
                  : "Notifications"
              }
              className="relative gap-2 px-2.5 text-muted-foreground hover:text-foreground"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
                  {formatUnreadBadge(unreadCount)}
                </span>
              )}
            </Button>
          </DialogPrimitive.Trigger>

          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[430px] flex-col border-l border-border bg-background shadow-2xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right duration-200"
            >
              {/* Drawer Header */}
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
                <div className="flex items-center gap-2">
                  <DialogPrimitive.Title className="text-sm font-semibold">
                    Notifications
                  </DialogPrimitive.Title>
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {ROLE_LABELS[effectiveRole]}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={unreadCount === 0}
                    onClick={markAllAsRead}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <CheckCheck className="size-3.5" />
                    Mark all read
                  </Button>
                  <DialogPrimitive.Close asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Close notifications"
                    >
                      <X className="size-4" />
                    </Button>
                  </DialogPrimitive.Close>
                </div>
              </div>

              {/* Inline Compact Filter Bar */}
              <div className="flex items-center justify-between border-b border-border bg-muted/25 px-4 py-2 text-xs">
                <span className="text-muted-foreground tabular-nums">
                  {unreadCount > 0
                    ? `${formatUnreadBadge(unreadCount)} unread`
                    : "All read"}
                </span>

                <button
                  type="button"
                  onClick={() => setUnreadOnly((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                    unreadOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  {unreadOnly && <Check className="size-3" />}
                  Unread only
                </button>
              </div>

              {/* Dense List */}
              <div className="flex-1 overflow-y-auto divide-y divide-border">
                {visibleItems.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
                    <Inbox className="mb-3 size-7 text-muted-foreground/60" />
                    <p className="text-sm font-medium">
                      {unreadOnly && notifications.length > 0
                        ? "No unread notifications"
                        : "No notifications yet"}
                    </p>
                    <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                      {unreadOnly && notifications.length > 0
                        ? "Turn off Unread only to browse earlier items."
                        : "Updates about comments and refunds will appear here."}
                    </p>
                  </div>
                ) : (
                  visibleItems.map((item) => (
                    <DenseNotificationRow
                      key={item.id}
                      item={item}
                      onSelect={handleSelect}
                    />
                  ))
                )}
              </div>

              {/* Hybrid Footer Link → Full Archive Page */}
              <div className="flex shrink-0 items-center justify-between border-t border-border bg-muted/20 px-4 py-3">
                <span className="text-[11px] text-muted-foreground">
                  Drawer + archive hybrid
                </span>
                <Link
                  to={buildHrefWithVariant("/notifications")}
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:underline"
                >
                  View all notifications
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </div>
    </header>
  );
}

export function VariantCFullPage() {
  const {
    notifications,
    unreadCount,
    effectiveRole,
    markAllAsRead,
    openNotification,
  } = useNotificationsPrototype();
  const [unreadOnly, setUnreadOnly] = React.useState(false);

  const visibleItems = React.useMemo(
    () => (unreadOnly ? notifications.filter((n) => !n.read) : notifications),
    [notifications, unreadOnly]
  );

  return (
    <div className="mx-auto max-w-4xl px-8 py-8 pb-24">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            All Notifications
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Archive view for {ROLE_LABELS[effectiveRole]} ·{" "}
            {unreadCount > 0 ? `${formatUnreadBadge(unreadCount)} unread` : "All caught up"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={unreadOnly ? "default" : "outline"}
            size="xs"
            onClick={() => setUnreadOnly((v) => !v)}
          >
            {unreadOnly && <Check className="size-3" />}
            Unread only
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={unreadCount === 0}
            onClick={markAllAsRead}
          >
            <CheckCheck className="size-3.5" />
            Mark all read
          </Button>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card divide-y divide-border">
        {visibleItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <Inbox className="mb-3 size-7 text-muted-foreground/60" />
            <p className="text-sm font-medium">
              {unreadOnly && notifications.length > 0
                ? "No unread notifications"
                : "No notifications yet"}
            </p>
          </div>
        ) : (
          visibleItems.map((item) => (
            <DenseNotificationRow
              key={item.id}
              item={item}
              onSelect={openNotification}
            />
          ))
        )}
      </div>
    </div>
  );
}
