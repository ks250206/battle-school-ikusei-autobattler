import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";

// GitHub Pages のプロジェクトサイト配下で配信する。カスタムドメイン時は VITE_BASE で上書きする。
const base = process.env.VITE_BASE ?? "/battle-school-ikusei-autobattler/";

export default defineConfig({
  base,
  plugins: lazyPlugins(() => [react(), tailwindcss()]),
  worker: {
    format: "es",
  },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 4096,
  },
  test: {
    include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
  fmt: {
    printWidth: 120,
    ignorePatterns: ["dist/**", "pnpm-lock.yaml", "SPEC.md"],
  },
  lint: {
    ignorePatterns: ["dist/**", "playwright-report/**", "test-results/**"],
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": ["warn", { allowConstantExport: true }],
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
});
