/**
 * PROTOTYPE VARIANT B — Sidebar Nav Item → Dedicated /notifications Page
 *
 * - Entry point: First-class "Notifications" NavLink inside Sidebar <nav> with right-aligned count pill
 * - Open mode: Dedicated full-page /notifications inbox (no popover)
 * - Item anatomy: UserAvatar + tiny event badge corner icon, time-grouped cards, indented quote block,
 *   unread left accent bar, hover mark read/unread quick action
 * - Role handling: Same page layout, with role-adaptive category filter chips when multiple categories exist
 */

import * as React from "react";
import { Link, NavLink } from "react-router";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Circle,
  CornerDownRight,
  MessageSquare,
  Receipt,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { UserAvatar } from "~/components/user-avatar";
import {
  formatUnreadBadge,
  useNotificationsPrototype,
} from "./context";
import {
  ROLE_LABELS,
  type NotificationType,
  type PrototypeNotification,
} from "./fixtures";

export function VariantBSidebarNavItem() {
  const { unreadCount, buildHrefWithVariant } = useNotificationsPrototype();

  return (
    <NavLink
      to={buildHrefWithVariant("/notifications")}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <Bell className="size-4 shrink-0" />
      <span className="flex-1">Notifications</span>
      {unreadCount > 0 && (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
          {formatUnreadBadge(unreadCount)}
        </span>
      )}
    </NavLink>
  );
}

function CornerEventBadge({ type }: { type: NotificationType }) {
  switch (type) {
    case "refund_request_approved":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-card">
          <CheckCircle2 className="size-2.5" />
        </span>
      );
    case "refund_request_declined":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-rose-600 text-white ring-2 ring-card">
          <XCircle className="size-2.5" />
        </span>
      );
    case "refund_request_opened":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-amber-600 text-white ring-2 ring-card">
          <Receipt className="size-2.5" />
        </span>
      );
    case "lesson_comment_created":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-sky-600 text-white ring-2 ring-card">
          <MessageSquare className="size-2.5" />
        </span>
      );
    case "comment_reply_created":
      return (
        <span className="flex size-4 items-center justify-center rounded-full bg-violet-600 text-white ring-2 ring-card">
          <CornerDownRight className="size-2.5" />
        </span>
      );
  }
}

function AvatarWithBadge({ item }: { item: PrototypeNotification }) {
  return (
    <div className="relative shrink-0">
      {item.actorName ? (
        <UserAvatar
          name={item.actorName}
          avatarUrl={item.actorAvatarUrl}
          className="size-10"
        />
      ) : (
        <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <ShieldCheck className="size-5" />
        </div>
      )}
      <div className="absolute -bottom-0.5 -right-0.5">
        <CornerEventBadge type={item.type} />
      </div>
    </div>
  );
}

const TIME_GROUPS: PrototypeNotification["group"][] = [
  "Today",
  "Earlier this week",
  "Older",
];

export function VariantBInboxPage() {
  const {
    notifications,
    unreadCount,
    effectiveRole,
    markAllAsRead,
    toggleRead,
    openNotification,
    buildHrefWithVariant,
  } = useNotificationsPrototype();

  const [readFilter, setReadFilter] = React.useState<"all" | "unread">("all");
  const [categoryFilter, setCategoryFilter] = React.useState<
    "all" | "refunds" | "comments"
  >("all");

  // Role-adaptive category pills: only show category chips when this role can receive both types
  const hasMultipleCategories = effectiveRole !== "instructor";

  React.useEffect(() => {
    setCategoryFilter("all");
  }, [effectiveRole]);

  const filtered = React.useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === "unread" && n.read) return false;
      if (categoryFilter !== "all" && n.category !== categoryFilter)
        return false;
      return true;
    });
  }, [notifications, readFilter, categoryFilter]);

  const grouped = React.useMemo(() => {
    return TIME_GROUPS.map((group) => ({
      group,
      items: filtered.filter((item) => item.group === group),
    })).filter((section) => section.items.length > 0);
  }, [filtered]);

  return (
    <div className="mx-auto max-w-3xl px-8 py-8 pb-24">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Viewing as{" "}
            <span className="font-medium text-foreground">
              {ROLE_LABELS[effectiveRole]}
            </span>{" "}
            · {unreadCount > 0 ? `${formatUnreadBadge(unreadCount)} unread` : "All caught up"}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={unreadCount === 0}
          onClick={markAllAsRead}
        >
          <CheckCheck className="size-4" />
          Mark all as read
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={readFilter}
          onValueChange={(v) => setReadFilter(v as "all" | "unread")}
        >
          <TabsList>
            <TabsTrigger value="all">
              All
              <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                {notifications.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="unread">
              Unread
              {unreadCount > 0 && (
                <span className="ml-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                  {formatUnreadBadge(unreadCount)}
                </span>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {hasMultipleCategories && (
          <div className="flex items-center gap-1.5">
            {(
              [
                { key: "all", label: "All topics" },
                { key: "refunds", label: "Refunds" },
                { key: "comments", label: "Comments" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setCategoryFilter(chip.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  categoryFilter === chip.key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grouped Feed */}
      {grouped.length === 0 ? (
        <Card className="mt-6 flex flex-col items-center justify-center px-8 py-16 text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground ring-8 ring-muted/40">
            <BellOff className="size-6" />
          </div>
          <h2 className="text-base font-semibold">
            {notifications.length === 0
              ? "No notifications yet"
              : "Nothing matches this filter"}
          </h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            {notifications.length === 0
              ? "When someone replies to your comments or a refund request is updated, it will land here."
              : "You've caught up on everything here. Try switching back to All to view past notifications."}
          </p>
          <div className="mt-5 flex items-center gap-2">
            {notifications.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setReadFilter("all");
                  setCategoryFilter("all");
                }}
              >
                Show all notifications
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link to={buildHrefWithVariant("/courses")}>Browse courses</Link>
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="mt-6 space-y-6">
          {grouped.map(({ group, items }) => (
            <section key={group}>
              <h2 className="mb-2.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </h2>
              <Card className="gap-0 overflow-hidden py-0 divide-y divide-border">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      "group relative flex items-start gap-4 px-5 py-4 transition-colors hover:bg-accent/50",
                      !item.read && "bg-primary/[0.03] dark:bg-primary/[0.06]"
                    )}
                  >
                    {/* Left unread bar */}
                    {!item.read && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-1 bg-primary"
                      />
                    )}

                    <AvatarWithBadge item={item} />

                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="min-w-0 flex-1 text-left focus:outline-none"
                    >
                      <p
                        className={cn(
                          "text-sm leading-snug",
                          !item.read
                            ? "font-semibold text-foreground"
                            : "font-medium text-foreground/80"
                        )}
                      >
                        {item.title}
                      </p>

                      {item.preview && (
                        <blockquote className="mt-2 border-l-2 border-border pl-3 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                          {item.preview}
                        </blockquote>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{item.contextLabel}</span>
                        <span>·</span>
                        <span>{item.timeAgo}</span>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        title={item.read ? "Mark as unread" : "Mark as read"}
                        onClick={() => toggleRead(item.id)}
                        className="opacity-60 transition-opacity hover:opacity-100 group-hover:opacity-100"
                      >
                        {item.read ? (
                          <Circle className="size-3.5 text-muted-foreground" />
                        ) : (
                          <Check className="size-3.5 text-primary" />
                        )}
                      </Button>
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
