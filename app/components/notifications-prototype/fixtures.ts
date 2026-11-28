/**
 * PROTOTYPE FIXTURES — throwaway mock data for Wayfinder ticket #12
 * ("Notification 在 app 里长什么样、出现在哪里？").
 *
 * Uses the exact 5 notification types, English copy rules, and target routes
 * decided in ticket #11 ("第一批发送哪些 Notification 类型？").
 */

import { UserRole } from "~/db/schema";

export type NotificationType =
  | "refund_request_approved"
  | "refund_request_declined"
  | "refund_request_opened"
  | "lesson_comment_created"
  | "comment_reply_created";

export type PrototypeRole = "student" | "instructor" | "admin" | "team_admin";

export interface PrototypeNotification {
  id: string;
  type: NotificationType;
  /** Primary headline / summary (English, per ticket #11). */
  title: string;
  /** Actor name when triggered by a person; null for system/admin outcome notices. */
  actorName: string | null;
  actorAvatarUrl: string | null;
  /** Optional truncated quote preview (decisionNote or plain-text comment excerpt ~100 chars). */
  preview?: string;
  /** Secondary context shown in metadata rows (course name, lesson name, amount, etc.). */
  contextLabel: string;
  /** Optional role/hat tag for multi-hat users (e.g. "Team Licence", "Admin · Refunds"). */
  hatTag?: string;
  /** Category for role-adaptive filters. */
  category: "refunds" | "comments";
  /** Click destination inside Cadence. */
  href: string;
  /** Relative timestamp (full & compact). */
  timeAgo: string;
  shortTime: string;
  /** Time bucket for grouped inbox views. */
  group: "Today" | "Earlier this week" | "Older";
  read: boolean;
}

const AVATARS = {
  sarah: "https://api.dicebear.com/9.x/avataaars/svg?seed=sarah",
  marcus: "https://api.dicebear.com/9.x/avataaars/svg?seed=marcus",
  emma: "https://api.dicebear.com/9.x/avataaars/svg?seed=emma",
  liam: "https://api.dicebear.com/9.x/avataaars/svg?seed=liam",
  olivia: "https://api.dicebear.com/9.x/avataaars/svg?seed=olivia",
  james: "https://api.dicebear.com/9.x/avataaars/svg?seed=james",
  bossy: "https://api.dicebear.com/9.x/avataaars/svg?seed=bossy",
};

export const FIXTURES_BY_ROLE: Record<PrototypeRole, PrototypeNotification[]> = {
  student: [
    {
      id: "st-1",
      type: "comment_reply_created",
      title: 'Sarah Chen replied to your comment on "Primitive Types"',
      actorName: "Sarah Chen",
      actorAvatarUrl: AVATARS.sarah,
      preview:
        "Great question! Use `unknown` when the shape isn't verified yet, then narrow it with a type guard before...",
      contextLabel: "Introduction to TypeScript",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/4#comment-12",
      timeAgo: "6 minutes ago",
      shortTime: "6m",
      group: "Today",
      read: false,
    },
    {
      id: "st-2",
      type: "refund_request_approved",
      title:
        'Your refund request for "Introduction to TypeScript" ($79) was approved.',
      actorName: null,
      actorAvatarUrl: null,
      preview:
        "Approved within the 30-day window. Funds return to your original payment method in 5–10 business days.",
      contextLabel: "Individual Purchase · $79",
      category: "refunds",
      href: "/settings#refund-request-14",
      timeAgo: "2 hours ago",
      shortTime: "2h",
      group: "Today",
      read: false,
    },
    {
      id: "st-3",
      type: "comment_reply_created",
      title:
        'James Park replied to your comment on "Your First TypeScript Program"',
      actorName: "James Park",
      actorAvatarUrl: AVATARS.james,
      preview:
        "I ran into the exact same tsconfig error on Node 22 — setting moduleResolution to bundler fixed it for me.",
      contextLabel: "Introduction to TypeScript",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/3#comment-19",
      timeAgo: "Yesterday",
      shortTime: "1d",
      group: "Earlier this week",
      read: false,
    },
    {
      id: "st-4",
      type: "refund_request_declined",
      title:
        'Your refund request for "Advanced Node.js APIs" ($99) was declined.',
      actorName: null,
      actorAvatarUrl: null,
      preview:
        "This purchase is outside our 30-day refund window and more than 60% of the lessons have been completed.",
      contextLabel: "Individual Purchase · $99",
      category: "refunds",
      href: "/settings#refund-request-11",
      timeAgo: "4 days ago",
      shortTime: "4d",
      group: "Earlier this week",
      read: true,
    },
  ],

  instructor: [
    {
      id: "in-1",
      type: "lesson_comment_created",
      title: 'Emma Wilson commented on "Primitive Types"',
      actorName: "Emma Wilson",
      actorAvatarUrl: AVATARS.emma,
      preview:
        "Is there a runtime performance difference between using a union of string literals vs a const enum here?",
      contextLabel: "Introduction to TypeScript",
      hatTag: "Course Q&A",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/4#comment-21",
      timeAgo: "12 minutes ago",
      shortTime: "12m",
      group: "Today",
      read: false,
    },
    {
      id: "in-2",
      type: "lesson_comment_created",
      title: 'Liam Thompson commented on "Arrays and Tuples"',
      actorName: "Liam Thompson",
      actorAvatarUrl: AVATARS.liam,
      preview:
        "When I push onto a readonly tuple inside the starter repo, TypeScript flags it at compile time — is that...",
      contextLabel: "Introduction to TypeScript",
      hatTag: "Course Q&A",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/5#comment-24",
      timeAgo: "1 hour ago",
      shortTime: "1h",
      group: "Today",
      read: false,
    },
    {
      id: "in-3",
      type: "comment_reply_created",
      title:
        'Olivia Martinez replied to your comment on "Installing and Configuring TypeScript"',
      actorName: "Olivia Martinez",
      actorAvatarUrl: AVATARS.olivia,
      preview:
        "Thanks! Upgrading to TypeScript 5.8 resolved the issue completely.",
      contextLabel: "Introduction to TypeScript",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/2#comment-18",
      timeAgo: "5 hours ago",
      shortTime: "5h",
      group: "Today",
      read: false,
    },
    {
      id: "in-4",
      type: "lesson_comment_created",
      title: 'James Park commented on "What is TypeScript?"',
      actorName: "James Park",
      actorAvatarUrl: AVATARS.james,
      preview:
        "Could you share the link to the slides you showed at 04:15 comparing structural and nominal typing?",
      contextLabel: "Introduction to TypeScript",
      hatTag: "Course Q&A",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/1#comment-09",
      timeAgo: "3 days ago",
      shortTime: "3d",
      group: "Earlier this week",
      read: true,
    },
  ],

  admin: [
    {
      id: "ad-1",
      type: "refund_request_opened",
      title:
        'Liam Thompson requested a refund for "Introduction to TypeScript" ($79).',
      actorName: "Liam Thompson",
      actorAvatarUrl: AVATARS.liam,
      preview:
        "Purchased with the wrong account — hoping to re-buy under our company email instead.",
      contextLabel: "Open Refund Request · Individual Purchase",
      hatTag: "Admin · Refunds",
      category: "refunds",
      href: "/admin/refunds",
      timeAgo: "4 minutes ago",
      shortTime: "4m",
      group: "Today",
      read: false,
    },
    {
      id: "ad-2",
      type: "refund_request_opened",
      title:
        'Bossy McBossface requested a refund for "Introduction to TypeScript" ($395 · Team Licence).',
      actorName: "Bossy McBossface",
      actorAvatarUrl: AVATARS.bossy,
      preview:
        "Bought 5 seats for our Q4 onboarding cohort, but the team moved the training to Q1.",
      contextLabel: "Open Refund Request · Team Licence (5 seats)",
      hatTag: "Admin · Refunds",
      category: "refunds",
      href: "/admin/refunds",
      timeAgo: "48 minutes ago",
      shortTime: "48m",
      group: "Today",
      read: false,
    },
    {
      id: "ad-3",
      type: "comment_reply_created",
      title:
        'Sarah Chen replied to your comment on "What is TypeScript?"',
      actorName: "Sarah Chen",
      actorAvatarUrl: AVATARS.sarah,
      preview:
        "Good catch — I updated the course syllabus description so the prerequisites are clearer.",
      contextLabel: "Introduction to TypeScript",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/1#comment-05",
      timeAgo: "Yesterday",
      shortTime: "1d",
      group: "Earlier this week",
      read: false,
    },
    {
      id: "ad-4",
      type: "refund_request_opened",
      title:
        'Olivia Martinez requested a refund for "Advanced Node.js APIs" ($99).',
      actorName: "Olivia Martinez",
      actorAvatarUrl: AVATARS.olivia,
      preview: "Duplicate order submitted by mistake.",
      contextLabel: "Open Refund Request · Individual Purchase",
      hatTag: "Admin · Refunds",
      category: "refunds",
      href: "/admin/refunds",
      timeAgo: "6 days ago",
      shortTime: "6d",
      group: "Older",
      read: true,
    },
  ],

  team_admin: [
    {
      id: "ta-1",
      type: "refund_request_approved",
      title:
        'Your refund request for "Introduction to TypeScript" ($395 · Team Licence) was approved.',
      actorName: null,
      actorAvatarUrl: null,
      preview:
        "All 5 unclaimed seats have been revoked and the refund has been initiated to your billing card.",
      contextLabel: "Team Licence · 5 seats · $395",
      hatTag: "Team Licence",
      category: "refunds",
      href: "/team",
      timeAgo: "18 minutes ago",
      shortTime: "18m",
      group: "Today",
      read: false,
    },
    {
      id: "ta-2",
      type: "refund_request_declined",
      title:
        'Your refund request for "Advanced Node.js APIs" ($495 · Team Licence) was declined.',
      actorName: null,
      actorAvatarUrl: null,
      preview:
        "Three of the five team seats have already completed over 50% of the course.",
      contextLabel: "Team Licence · 5 seats · $495",
      hatTag: "Team Licence",
      category: "refunds",
      href: "/team",
      timeAgo: "3 hours ago",
      shortTime: "3h",
      group: "Today",
      read: false,
    },
    {
      id: "ta-3",
      type: "comment_reply_created",
      title: 'Marcus Johnson replied to your comment on "Arrays and Tuples"',
      actorName: "Marcus Johnson",
      actorAvatarUrl: AVATARS.marcus,
      preview:
        "Yes! Feel free to use the exercise repo internally for your team workshop.",
      contextLabel: "Introduction to TypeScript",
      category: "comments",
      href: "/courses/introduction-to-typescript/lessons/5#comment-30",
      timeAgo: "2 days ago",
      shortTime: "2d",
      group: "Earlier this week",
      read: true,
    },
  ],
};

export function resolveRoleFromUser(
  currentUser: { role: UserRole } | null,
  isTeamAdmin: boolean
): PrototypeRole {
  if (!currentUser) return "student";
  if (currentUser.role === UserRole.Admin) return "admin";
  if (currentUser.role === UserRole.Instructor) return "instructor";
  if (isTeamAdmin) return "team_admin";
  return "student";
}

export const ROLE_LABELS: Record<PrototypeRole, string> = {
  student: "Student",
  instructor: "Instructor",
  admin: "Platform Admin",
  team_admin: "Team Admin",
};
