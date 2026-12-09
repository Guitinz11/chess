import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["lib/**/*.test.ts", "shared/**/*.test.ts", "server/**/*.test.ts"],
    testTimeout: 120000,
  },
});
