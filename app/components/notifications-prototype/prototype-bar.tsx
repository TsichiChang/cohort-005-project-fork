/**
 * PROTOTYPE FLOATING BAR — connects PrototypeSwitcher to Notification prototype state.
 * Surfaces active variant, fixture preset (Normal / Empty / All read / 99+),
 * and role preview (Auto from DevUI or manual override).
 */

import { PrototypeSwitcher } from "~/components/prototype-switcher";
import {
  NOTIFICATION_VARIANTS,
  formatUnreadBadge,
  useNotificationsPrototype,
  type PrototypePreset,
  type RoleOverride,
} from "./context";
import { ROLE_LABELS } from "./fixtures";

export function NotificationsPrototypeBar() {
  const {
    variant,
    setVariant,
    preset,
    setPreset,
    roleOverride,
    setRoleOverride,
    effectiveRole,
    unreadCount,
  } = useNotificationsPrototype();

  return (
    <PrototypeSwitcher
      variants={NOTIFICATION_VARIANTS}
      current={variant}
      onChange={setVariant}
      extra={
        <>
          <select
            aria-label="Prototype state preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as PrototypePreset)}
            className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100 outline-none hover:bg-zinc-700"
          >
            <option value="normal">State: Normal</option>
            <option value="empty">State: Empty</option>
            <option value="all-read">State: All Read</option>
            <option value="overflow">State: 99+</option>
          </select>

          <select
            aria-label="Prototype role preview"
            value={roleOverride}
            onChange={(e) => setRoleOverride(e.target.value as RoleOverride)}
            className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100 outline-none hover:bg-zinc-700"
          >
            <option value="auto">Role: Auto ({ROLE_LABELS[effectiveRole]})</option>
            <option value="student">Role: Student</option>
            <option value="instructor">Role: Instructor</option>
            <option value="admin">Role: Platform Admin</option>
            <option value="team_admin">Role: Team Admin</option>
          </select>

          <span className="rounded-full bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
            {formatUnreadBadge(unreadCount)} unread
          </span>
        </>
      }
    />
  );
}
