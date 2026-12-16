import { boolean, jsonb, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { onboardingSteps } from "@/lib/domain/onboarding";
import { authUser } from "@/db/schema/neonAuth";

export type Address = {
  street: string;
  city: string;
  zip: string;
  state: string;
  country: string;
  lat: number | null;
  lng: number | null;
};

export const themeEnum = pgEnum("theme", ["system", "light", "dark"]);
export const onboardingStepEnum = pgEnum("onboarding_step", onboardingSteps);

export const profile = pgTable("profile", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUser.id, { onDelete: "cascade" }),
  firstName: text("first_name"),
  lastName: text("last_name"),
  phoneCc: text("phone_cc"),
  phone: text("phone"),
  homeAddress: jsonb("home_address").$type<Address>(),
  jobAddress: jsonb("job_address").$type<Address>(),
  timezone: text("timezone"),
  avatarUrl: text("avatar_url"),
  theme: themeEnum("theme").notNull().default("system"),
  alertsInApp: boolean("alerts_in_app").notNull().default(true),
  digestEmail: boolean("digest_email").notNull().default(false),
  onboardingStep: onboardingStepEnum("onboarding_step").notNull().default("contact"),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  offerSlot: smallint("offer_slot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type Profile = typeof profile.$inferSelect;
