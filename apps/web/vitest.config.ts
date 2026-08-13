import { defaultExclude, defineConfig } from "vitest/config";

export default defineConfig({
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    globals: true,
    exclude: [...defaultExclude, "e2e/**"],
  },
});
