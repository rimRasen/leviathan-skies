import { defineConfig } from 'vitest/config';

// Some tests play out many minutes of dogfights, which takes a while when all files run at once.
export default defineConfig({ test: { testTimeout: 20000 } });
