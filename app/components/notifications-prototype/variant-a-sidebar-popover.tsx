/**
 * PROTOTYPE VARIANT A — Sidebar Bell + Popover (No dedicated page)
 *
 * - Entry point: Bell icon button in Sidebar top header next to "Cadence"
 * - Open mode: Floating Radix Popover anchored to the right of the sidebar
 * - Item anatomy: Semantic event-type circular icon badge + title + 1-line preview + time + right unread dot
 * - Role handling: Unified identical UI across all four roles
 */

import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import {
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  CornerDownRight,
  MessageSquare,
  Receipt,
  XCircle,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  formatUnreadBadge,
  useNotificationsPrototype,
} from "./context";
import type { NotificationType, PrototypeNotification } from "./fixtures";

function EventTypeIcon({ type }: { type: NotificationType }) {
  switch (type) {
    case "refund_request_approved":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
        </span>
      );
    case "refund_request_declined":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
          <XCircle className="size-4" />
        </span>
      );
    case "refund_request_opened":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
          <Receipt className="size-4" />
        </span>
      );
    case "lesson_comment_created":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400">
          <MessageSquare className="size-4" />
        </span>
      );
    case "comment_reply_created":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-400">
          <CornerDownRight className="size-4" />
        </span>
      );
  }
}

export function VariantASidebarBell() {
  const { notifications, unreadCount, markAllAsRead, openNotification } =
    useNotificationsPrototype();
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<"all" | "unread">("all");

  const visibleItems = React.useMemo(
    () => (tab === "unread" ? notifications.filter((n) => !n.read) : notifications),
    [notifications, tab]
  );

  function handleSelect(item: PrototypeNotification) {
    setOpen(false);
    openNotification(item);
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications"
          }
          className={cn(
            "relative inline-flex size-8 items-center justify-center rounded-md text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            open && "bg-sidebar-accent text-sidebar-accent-foreground"
          )}
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
              {formatUnreadBadge(unreadCount)}
            </span>
          )}
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="right"
          align="start"
          sideOffset={14}
          collisionPadding={12}
          className="z-50 w-[400px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Notifications</h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground tabular-nums">
                  {formatUnreadBadge(unreadCount)} unread
                </span>
              )}
            </div>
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
          </div>

          {/* Filter Tabs */}
          <div className="border-b border-border px-4 py-2">
            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v as "all" | "unread")}
            >
              <TabsList className="h-8 w-full grid grid-cols-2">
                <TabsTrigger value="all" className="text-xs">
                  All
                </TabsTrigger>
                <TabsTrigger value="unread" className="text-xs">
                  Unread
                  {unreadCount > 0 && (
                    <span className="ml-1 rounded-full bg-muted-foreground/15 px-1.5 py-0.2 text-[10px] tabular-nums">
                      {formatUnreadBadge(unreadCount)}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Notification Stream */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-border/70">
            {visibleItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <BellOff className="size-4" />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {tab === "unread" && notifications.length > 0
                    ? "You're all caught up"
                    : "No notifications yet"}
                </p>
                <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                  {tab === "unread" && notifications.length > 0
                    ? "You have read every notification. Switch to All to revisit earlier updates."
                    : "Replies to your comments and refund updates will show up here."}
                </p>
              </div>
            ) : (
              visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={cn(
                    "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/70",
                    !item.read && "bg-primary/[0.035] dark:bg-primary/[0.06]"
                  )}
                >
                  <EventTypeIcon type={item.type} />
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-sm leading-snug",
                        !item.read
                          ? "font-medium text-foreground"
                          : "font-normal text-foreground/80"
                      )}
                    >
                      {item.title}
                    </p>
                    {item.preview && (
                      <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                        “{item.preview}”
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-muted-foreground/80">
                      {item.timeAgo}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center pt-1.5">
                    <span
                      aria-label={item.read ? "Read" : "Unread"}
                      className={cn(
                        "size-2 rounded-full",
                        !item.read ? "bg-blue-500" : "bg-transparent"
                      )}
                    />
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Popover Footer — intentionally no separate page in Variant A */}
          <div className="border-t border-border bg-muted/30 px-4 py-2 text-center text-[11px] text-muted-foreground">
            Popover-only model · Click any item to jump &amp; mark read
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
