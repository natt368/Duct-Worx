import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offline } from './offline.ts';

// The site lives at natt368.github.io/Duct-Worx/ so every address starts with the repo name.
export default defineConfig({
  base: '/Duct-Worx/',
  plugins: [react(), offline()],
});
