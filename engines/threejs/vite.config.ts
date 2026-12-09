import { defineConfig } from 'vite';
// Allow importing engine-agnostic /data from repo root.
export default defineConfig({
  base: './',
  server: { fs: { allow: ['../..'] } },
});
