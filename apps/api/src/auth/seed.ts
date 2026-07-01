import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { hashPassword } from "./password";

export async function seedInitialAdmin() {
  const email = process.env.INITIAL_ADMIN_EMAIL;
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const name = process.env.INITIAL_ADMIN_NAME ?? "Admin";
  if (!email || !password) {
    console.warn(
      "[seed] INITIAL_ADMIN_EMAIL or INITIAL_ADMIN_PASSWORD missing; skipping admin seed.",
    );
    return;
  }
  const existing = db.select().from(users).where(eq(users.email, email)).get();
  if (existing) return;
  const passwordHash = await hashPassword(password);
  db.insert(users)
    .values({ email, passwordHash, displayName: name, role: "admin" })
    .run();
  console.log(`[seed] created initial admin ${email}`);
}
