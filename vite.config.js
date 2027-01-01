import { defineConfig } from 'vite';
import { scilly } from '../world/vite.js';

export default defineConfig({ plugins: [scilly({ data: process.env.SCILLY_DATA })] });
