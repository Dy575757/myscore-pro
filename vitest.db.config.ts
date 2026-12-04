import { defineConfig } from "vitest/config";

// Needs DATABASE_URL pointing at a database that has the shim + migrations applied
// (scripts/test-db.sh leaves one called msp_test).
export default defineConfig({ test: { include: ["tests/db/*.test.ts"], testTimeout: 30_000 } });
