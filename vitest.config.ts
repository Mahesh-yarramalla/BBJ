import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [
    {
      name: "test-server-only-marker",
      enforce: "pre",
      resolveId(source) {
        if (source === "server-only") return "\0server-only";
      },
      load(id) {
        if (id === "\0server-only") return "export {};";
      },
    },
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  ssr: {
    noExternal: ["server-only"],
  },
});
