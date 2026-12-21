import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// Next to a NESSWA folder (the working copy) the build goes into NESSWA/admin; inside the git
// repository, where this folder sits beside admin/, it goes into ../admin.
const outDir = fs.existsSync(new URL('../NESSWA', import.meta.url)) ? '../NESSWA/admin' : '../admin';

// The dashboard is built as plain files into the website folder (NESSWA/admin), so it uploads to
// Hostinger with the rest of the site and opens at nesswaelitestore.com/admin.
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  build: {
    outDir,
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // `npm run dev` here needs the website running on :8080 (`npm start` in E:\neswa) for
    // assets/js/settings.js and the product photos.
    proxy: { '/assets': 'http://localhost:8080' },
  },
});
