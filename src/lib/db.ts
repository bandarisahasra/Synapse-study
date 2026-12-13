
import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing from environment variables");
}

const client = postgres(connectionString, {
  prepare: false,
  max: 5,
});

export const db = drizzle(client, { schema });
