import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_API_BASE_URL;
  // origin과 같아야 경로나 끝의 /가 섞여 API 주소가 어긋나지 않는다
  const parsed = URL.parse(url);
  if (!['http:', 'https:'].includes(parsed?.protocol) || parsed.origin !== url) {
    throw new Error('VITE_API_BASE_URL이 없거나 잘못됐습니다. frontend/.env에 VITE_API_BASE_URL=http://localhost:3000 처럼 /api와 끝의 / 없이 쓰세요.');
  }
  // 포트가 바뀌면 백엔드의 CORS_ORIGIN과 어긋난다
  return { plugins: [react()], server: { port: 5173, strictPort: true } };
});
