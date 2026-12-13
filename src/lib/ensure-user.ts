
import "server-only";

import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { users } from "@/lib/schema";

export async function ensureUser() {
  const { userId } = await auth();

  if (!userId) {
    return null;
  }

  const clerkUser = await currentUser();

  if (!clerkUser) {
    return null;
  }

  const email = clerkUser.primaryEmailAddress?.emailAddress;

  if (!email) {
    throw new Error("Authenticated user has no primary email address");
  }

  await db
    .insert(users)
    .values({
      id: userId,
      email,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        email,
      },
    });

  return {
    id: userId,
    email,
  };
}

