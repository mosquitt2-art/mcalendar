import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { log } from './log.js';

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => log('화면', pathname), [pathname]);

  return (
    <main>
      <Routes>
        <Route path="/" element={<h1>캘린더</h1>} />
        <Route path="/login" element={<h1>로그인</h1>} />
        <Route path="/signup" element={<h1>회원가입</h1>} />
        <Route path="/schedules" element={<h1>목록</h1>} />
        <Route path="/categories" element={<h1>카테고리</h1>} />
        <Route path="/shares" element={<h1>공유</h1>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  );
}
