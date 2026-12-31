import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import LanguageSwitch from './components/LanguageSwitch.jsx';
import ThemeSwitch from './components/ThemeSwitch.jsx';
import { language } from './i18n.js';
import { log } from './log.js';
import './styles.css';

log('시작');
document.documentElement.lang = language;
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
    <footer className="preferences">
      <LanguageSwitch />
      <ThemeSwitch />
    </footer>
  </BrowserRouter>,
);
