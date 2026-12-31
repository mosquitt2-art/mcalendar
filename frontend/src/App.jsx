import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { refresh, wasLoggedIn } from './api.js';
import LoadStatus from './components/LoadStatus.jsx';
import Menu from './components/Menu.jsx';
import { log } from './log.js';
import CalendarPage from './pages/CalendarPage.jsx';
import CategoriesPage from './pages/CategoriesPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SchedulesPage from './pages/SchedulesPage.jsx';
import SharesPage from './pages/SharesPage.jsx';
import SignupPage from './pages/SignupPage.jsx';

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => log('화면', pathname), [pathname]);

  const [auth, setAuth] = useState('checking'); // checking | failed | in | out
  // 캘린더와 목록이 함께 쓴다(L-12)
  const [filter, setFilter] = useState({ userIds: [], categoryIds: [] });

  const start = useCallback(() => {
    setAuth('checking');
    refresh().then(() => setAuth('in'), (error) => setAuth(error.status === 401 ? 'out' : 'failed'));
  }, []);
  useEffect(() => start(), [start]);

  if (auth === 'checking' || auth === 'failed') {
    return (
      <main>
        <LoadStatus error={auth === 'failed'} onRetry={start} />
      </main>
    );
  }

  if (auth === 'out') {
    return (
      <main>
        <Routes>
          <Route path="/login" element={<LoginPage expired={wasLoggedIn()} />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </main>
    );
  }

  return (
    <>
      <Menu />
      <main>
        <Routes>
          <Route path="/" element={<CalendarPage filter={filter} onFilterChange={setFilter} />} />
          <Route path="/schedules" element={<SchedulesPage filter={filter} onFilterChange={setFilter} />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/shares" element={<SharesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
