import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    // Calendar day in the shooter's own timezone (YYYY-MM-DD)
    localDate: varchar("local_date", { length: 10 }).notNull(),
    durationSec: integer("duration_sec").notNull().default(0),
    cameraFacing: varchar("camera_facing", { length: 16 })
      .notNull()
      .default("environment"),
    isDemo: boolean("is_demo").notNull().default(false),
    ownerId: text("owner_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("sessions_local_date_idx").on(t.localDate), index("sessions_owner_id_idx").on(t.ownerId)],
);

export const shots = pgTable(
  "shots",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    made: boolean("made").notNull(),
    // near | mid | three | unknown
    zone: varchar("zone", { length: 12 }).notNull().default("unknown"),
    // catch_and_shoot | pull_up_1 | pull_up_2 | layup | floater | unknown
    shotType: varchar("shot_type", { length: 24 }).notNull().default("unknown"),
    distanceFt: real("distance_ft"),
    dribbles: integer("dribbles").notNull().default(0),
    releaseX: real("release_x"),
    releaseY: real("release_y"),
    takenAtMs: integer("taken_at_ms").notNull().default(0),
    confidence: real("confidence").notNull().default(0.8),
    source: varchar("source", { length: 10 }).notNull().default("auto"),
  },
  (t) => [index("shots_session_idx").on(t.sessionId)],
);

export type SessionRow = typeof sessions.$inferSelect;
export type ShotRow = typeof shots.$inferSelect;


export const arqosAccess = pgTable("arqos_access", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull(),
  role: text("role").notNull().default("tester"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
