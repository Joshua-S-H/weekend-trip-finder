import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative paths so the build works from any folder or host.
  base: './',
  plugins: [svelte()],
})
