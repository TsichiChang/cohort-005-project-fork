import { afterEach, beforeEach } from "vitest";
import { db, bindDbToInMemoryForTests, resetDbForTests } from "~/db";
import {
  CourseStatus,
  LessonProgressStatus,
  TeamMemberRole,
  UserRole,
  categories,
  coupons,
  courses,
  enrollments,
  lessonProgress,
  lessons,
  modules,
  purchases,
  teamMembers,
  teams,
  users,
  videoWatchEvents,
} from "~/db/schema";
import { setCurrentUserId, setDevCountry } from "~/lib/session";

let sequence = 0;

function nextValue(prefix: string) {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

export type TestUser = typeof users.$inferSelect;
export type TestCategory = typeof categories.$inferSelect;
export type TestCourse = typeof courses.$inferSelect;
export type TestModule = typeof modules.$inferSelect;
export type TestLesson = typeof lessons.$inferSelect;
export type TestPurchase = typeof purchases.$inferSelect;
export type TestEnrollment = typeof enrollments.$inferSelect;
export type TestTeam = typeof teams.$inferSelect;
export type TestCoupon = typeof coupons.$inferSelect;

export function setupRouteTestHarness() {
  beforeEach(async () => {
    await bindDbToInMemoryForTests();
  });

  afterEach(() => {
    resetDbForTests();
  });

  return testHarness;
}

export function createUser(
  input: {
    role?: UserRole;
    name?: string;
    email?: string;
    avatarUrl?: string | null;
    bio?: string | null;
    createdAt?: string;
  } = {}
): TestUser {
  const suffix = nextValue("user");
  return db
    .insert(users)
    .values({
      name: input.name ?? `Test ${suffix}`,
      email: input.email ?? `${suffix}@example.com`,
      role: input.role ?? UserRole.Student,
      avatarUrl: input.avatarUrl ?? null,
      bio: input.bio ?? null,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createCategory(
  input: { name?: string; slug?: string } = {}
): TestCategory {
  const suffix = nextValue("category");
  return db
    .insert(categories)
    .values({
      name: input.name ?? `Category ${suffix}`,
      slug: input.slug ?? suffix,
    })
    .returning()
    .get();
}

export function createPublishedCourse(
  input: {
    instructorId?: number;
    categoryId?: number;
    title?: string;
    slug?: string;
    description?: string;
    salesCopy?: string;
    notes?: string | null;
    coverImageUrl?: string | null;
    price?: number;
    pppEnabled?: boolean;
    createdAt?: string;
    updatedAt?: string;
  } = {}
): TestCourse {
  const suffix = nextValue("course");
  const instructorId =
    input.instructorId ?? createUser({ role: UserRole.Instructor }).id;
  const categoryId = input.categoryId ?? createCategory().id;
  return db
    .insert(courses)
    .values({
      title: input.title ?? `Course ${suffix}`,
      slug: input.slug ?? suffix,
      description: input.description ?? `Description for ${suffix}`,
      notes: input.notes ?? null,
      salesCopy:
        input.salesCopy ?? `# Course ${suffix}\n\nLearn something useful.`,
      instructorId,
      categoryId,
      status: CourseStatus.Published,
      coverImageUrl: input.coverImageUrl ?? null,
      price: input.price ?? 10_000,
      pppEnabled: input.pppEnabled ?? true,
      createdAt: input.createdAt ?? new Date().toISOString(),
      updatedAt: input.updatedAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createModule(input: {
  courseId: number;
  title?: string;
  position?: number;
  createdAt?: string;
}): TestModule {
  return db
    .insert(modules)
    .values({
      courseId: input.courseId,
      title: input.title ?? `Module ${nextValue("module")}`,
      position: input.position ?? 1,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createLesson(input: {
  moduleId: number;
  title?: string;
  content?: string | null;
  videoUrl?: string | null;
  githubRepoUrl?: string | null;
  position?: number;
  durationMinutes?: number | null;
  createdAt?: string;
}): TestLesson {
  return db
    .insert(lessons)
    .values({
      moduleId: input.moduleId,
      title: input.title ?? `Lesson ${nextValue("lesson")}`,
      content: input.content ?? "Lesson content",
      videoUrl: input.videoUrl ?? "https://example.com/video.mp4",
      githubRepoUrl: input.githubRepoUrl ?? null,
      position: input.position ?? 1,
      durationMinutes: input.durationMinutes ?? 10,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createPurchase(input: {
  userId: number;
  courseId: number;
  amountPaid?: number;
  country?: string | null;
  createdAt?: string;
}): TestPurchase {
  return db
    .insert(purchases)
    .values({
      userId: input.userId,
      courseId: input.courseId,
      amountPaid: input.amountPaid ?? 10_000,
      country: input.country ?? null,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createEnrollment(input: {
  userId: number;
  courseId: number;
  enrolledAt?: string;
  completedAt?: string | null;
  revokedAt?: string | null;
}): TestEnrollment {
  return db
    .insert(enrollments)
    .values({
      userId: input.userId,
      courseId: input.courseId,
      enrolledAt: input.enrolledAt ?? new Date().toISOString(),
      completedAt: input.completedAt ?? null,
      revokedAt: input.revokedAt ?? null,
    })
    .returning()
    .get();
}

export function createLessonProgress(input: {
  userId: number;
  lessonId: number;
  status?: LessonProgressStatus;
  completedAt?: string | null;
}) {
  return db
    .insert(lessonProgress)
    .values({
      userId: input.userId,
      lessonId: input.lessonId,
      status: input.status ?? LessonProgressStatus.Completed,
      completedAt: input.completedAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createVideoWatchEvent(input: {
  userId: number;
  lessonId: number;
  eventType?: string;
  positionSeconds?: number;
  createdAt?: string;
}) {
  return db
    .insert(videoWatchEvents)
    .values({
      userId: input.userId,
      lessonId: input.lessonId,
      eventType: input.eventType ?? "progress",
      positionSeconds: input.positionSeconds ?? 60,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createTeam(input: { createdAt?: string } = {}): TestTeam {
  return db
    .insert(teams)
    .values({ createdAt: input.createdAt ?? new Date().toISOString() })
    .returning()
    .get();
}

export function addTeamMember(input: {
  teamId: number;
  userId: number;
  role?: TeamMemberRole;
  createdAt?: string;
}) {
  return db
    .insert(teamMembers)
    .values({
      teamId: input.teamId,
      userId: input.userId,
      role: input.role ?? TeamMemberRole.Member,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createCoupon(input: {
  teamId: number;
  courseId: number;
  purchaseId: number;
  code?: string;
  redeemedByUserId?: number | null;
  redeemedAt?: string | null;
  createdAt?: string;
}): TestCoupon {
  return db
    .insert(coupons)
    .values({
      teamId: input.teamId,
      courseId: input.courseId,
      purchaseId: input.purchaseId,
      code: input.code ?? nextValue("coupon"),
      redeemedByUserId: input.redeemedByUserId ?? null,
      redeemedAt: input.redeemedAt ?? null,
      createdAt: input.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

export function createTeamWithCoupons(input: {
  adminUserId: number;
  courseId: number;
  purchaseId: number;
  quantity?: number;
  redeemedByUserId?: number | null;
}) {
  const team = createTeam();
  addTeamMember({
    teamId: team.id,
    userId: input.adminUserId,
    role: TeamMemberRole.Admin,
  });

  const quantity = input.quantity ?? 1;
  const createdCoupons: TestCoupon[] = [];
  for (let index = 0; index < quantity; index += 1) {
    createdCoupons.push(
      createCoupon({
        teamId: team.id,
        courseId: input.courseId,
        purchaseId: input.purchaseId,
        redeemedByUserId: input.redeemedByUserId ?? null,
        redeemedAt:
          input.redeemedByUserId === undefined || input.redeemedByUserId === null
            ? null
            : new Date().toISOString(),
      })
    );
  }

  return { team, coupons: createdCoupons };
}

function cookiePair(setCookie: string) {
  return setCookie.split(";")[0];
}

export async function buildAuthenticatedRequest(
  user: TestUser | number,
  input: {
    url?: string;
    method?: string;
    country?: string | null;
    formData?: Record<string, string | number | boolean>;
    headers?: HeadersInit;
    body?: BodyInit | null;
  } = {}
): Promise<Request> {
  const url = input.url ?? "http://localhost/";
  const userId = typeof user === "number" ? user : user.id;
  let cookie = cookiePair(await setCurrentUserId(new Request(url), userId));

  if (input.country !== undefined) {
    cookie = cookiePair(
      await setDevCountry(
        new Request(url, { headers: { Cookie: cookie } }),
        input.country
      )
    );
  }

  const headers = new Headers(input.headers);
  headers.set("Cookie", cookie);

  let body = input.body ?? undefined;
  if (input.formData) {
    const form = new URLSearchParams();
    for (const [key, value] of Object.entries(input.formData)) {
      form.set(key, String(value));
    }
    body = form;
  }

  return new Request(url, {
    method: input.method ?? (body ? "POST" : "GET"),
    headers,
    body,
  });
}

export const testHarness = {
  db,
  createUser,
  createCategory,
  createPublishedCourse,
  createModule,
  createLesson,
  createPurchase,
  createEnrollment,
  createLessonProgress,
  createVideoWatchEvent,
  createTeam,
  addTeamMember,
  createCoupon,
  createTeamWithCoupons,
  buildAuthenticatedRequest,
};
