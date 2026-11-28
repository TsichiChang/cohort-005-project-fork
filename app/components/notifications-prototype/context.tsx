/**
 * PROTOTYPE STATE CONTEXT — in-memory state for the 3 Notification UI variants
 * (Wayfinder ticket #12).
 *
 * Three radically different variants of Cadence's in-app Notification UI,
 * switchable via `?variant=A|B|C`, mounted directly inside `layout.app.tsx`.
 */

import * as React from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { UserRole } from "~/db/schema";
import {
  FIXTURES_BY_ROLE,
  resolveRoleFromUser,
  type PrototypeNotification,
  type PrototypeRole,
} from "./fixtures";

export type NotificationVariantKey = "A" | "B" | "C";
export type PrototypePreset = "normal" | "empty" | "all-read" | "overflow";
export type RoleOverride = "auto" | PrototypeRole;

export const NOTIFICATION_VARIANTS: {
  key: NotificationVariantKey;
  name: string;
  summary: string;
}[] = [
  {
    key: "A",
    name: "Sidebar Bell + Popover",
    summary: "Bell in sidebar header → floating popover only",
  },
  {
    key: "B",
    name: "Sidebar Nav → /notifications",
    summary: "First-class nav item → dedicated full-page inbox",
  },
  {
    key: "C",
    name: "Top Bar + Slide-Over Drawer",
    summary: "Top utility bar bell → right drawer + /notifications archive",
  },
];

function parseVariant(raw: string | null): NotificationVariantKey {
  if (raw === "A" || raw === "B" || raw === "C") return raw;
  return "A";
}

interface NotificationsPrototypeContextValue {
  variant: NotificationVariantKey;
  setVariant: (next: NotificationVariantKey) => void;
  preset: PrototypePreset;
  setPreset: (next: PrototypePreset) => void;
  roleOverride: RoleOverride;
  setRoleOverride: (next: RoleOverride) => void;
  effectiveRole: PrototypeRole;
  notifications: PrototypeNotification[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  toggleRead: (id: string) => void;
  markAllAsRead: () => void;
  openNotification: (item: PrototypeNotification) => void;
  buildHrefWithVariant: (to: string) => string;
}

const NotificationsPrototypeContext =
  React.createContext<NotificationsPrototypeContextValue | null>(null);

export function NotificationsPrototypeProvider({
  currentUser,
  isTeamAdmin,
  children,
}: {
  currentUser: { id: number; name: string; role: UserRole } | null;
  isTeamAdmin: boolean;
  children: React.ReactNode;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlVariant = searchParams.get("variant");
  const [rememberedVariant, setRememberedVariant] =
    React.useState<NotificationVariantKey>(() => parseVariant(urlVariant));

  React.useEffect(() => {
    if (urlVariant === "A" || urlVariant === "B" || urlVariant === "C") {
      setRememberedVariant(urlVariant);
    }
  }, [urlVariant]);

  const variant: NotificationVariantKey =
    urlVariant === "A" || urlVariant === "B" || urlVariant === "C"
      ? urlVariant
      : rememberedVariant;
  const [preset, setPreset] = React.useState<PrototypePreset>("normal");
  const [roleOverride, setRoleOverride] = React.useState<RoleOverride>("auto");

  const autoRole = resolveRoleFromUser(currentUser, isTeamAdmin);
  const effectiveRole: PrototypeRole =
    roleOverride === "auto" ? autoRole : roleOverride;

  const [notifications, setNotifications] = React.useState<
    PrototypeNotification[]
  >(() => buildList(effectiveRole, preset));
  const [extraOverflowUnread, setExtraOverflowUnread] = React.useState(0);

  React.useEffect(() => {
    setNotifications(buildList(effectiveRole, preset));
    setExtraOverflowUnread(preset === "overflow" ? 101 : 0);
  }, [effectiveRole, preset, currentUser?.id]);

  const setVariant = React.useCallback(
    (next: NotificationVariantKey) => {
      setRememberedVariant(next);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("variant", next);
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const buildHrefWithVariant = React.useCallback(
    (to: string) => {
      const [pathAndQuery, hash] = to.split("#");
      const [pathname, query] = pathAndQuery.split("?");
      const params = new URLSearchParams(query ?? "");
      params.set("variant", variant);
      return `${pathname}?${params.toString()}${hash ? `#${hash}` : ""}`;
    },
    [variant]
  );

  const markAsRead = React.useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  }, []);

  const toggleRead = React.useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: !n.read } : n))
    );
  }, []);

  const markAllAsRead = React.useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setExtraOverflowUnread(0);
  }, []);

  const openNotification = React.useCallback(
    (item: PrototypeNotification) => {
      markAsRead(item.id);
      navigate(buildHrefWithVariant(item.href));
    },
    [markAsRead, navigate, buildHrefWithVariant]
  );

  const unreadCount =
    notifications.filter((n) => !n.read).length + extraOverflowUnread;

  const value: NotificationsPrototypeContextValue = {
    variant,
    setVariant,
    preset,
    setPreset,
    roleOverride,
    setRoleOverride,
    effectiveRole,
    notifications,
    unreadCount,
    markAsRead,
    toggleRead,
    markAllAsRead,
    openNotification,
    buildHrefWithVariant,
  };

  return (
    <NotificationsPrototypeContext.Provider value={value}>
      {children}
    </NotificationsPrototypeContext.Provider>
  );
}

function buildList(
  role: PrototypeRole,
  preset: PrototypePreset
): PrototypeNotification[] {
  if (preset === "empty") return [];
  const base = FIXTURES_BY_ROLE[role].map((item) => ({ ...item }));
  if (preset === "all-read") {
    return base.map((item) => ({ ...item, read: true }));
  }
  return base;
}

export function useNotificationsPrototype() {
  const ctx = React.useContext(NotificationsPrototypeContext);
  if (!ctx) {
    throw new Error(
      "useNotificationsPrototype must be used inside NotificationsPrototypeProvider"
    );
  }
  return ctx;
}

export function formatUnreadBadge(count: number): string {
  if (count > 99) return "99+";
  return String(count);
}
