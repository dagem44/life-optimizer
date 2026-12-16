import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { aiBridge } from "./server/ai.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  return {
    base: env.VITE_BASE ?? "/",
    // Tests run their own server beside a running one, so each needs its own cache.
    ...(env.VITE_CACHE_DIR ? { cacheDir: env.VITE_CACHE_DIR } : {}),
    plugins: [react(), aiBridge(env)],
    build: {
      rollupOptions: {
        output: {
          manualChunks: (id: string) => {
            if (id.includes("maplibre-gl")) return "maplibre";
            if (id.includes("/three/")) return "three";
            if (id.includes("/gsap/")) return "gsap";
          },
        },
      },
    },
  };
});
