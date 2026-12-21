import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // относительные пути, чтобы сборку можно было положить в любую папку хостинга
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'] },
});
