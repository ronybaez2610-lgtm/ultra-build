import { Link, Outlet, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './icons';
import { useSettings } from '../state/data';

const TABS: { to: string; label: string; icon: IconName; match: string[] }[] = [
  { to: '/hoy', label: 'Hoy', icon: 'home', match: ['/hoy', '/dia', '/agenda', '/agua'] },
  { to: '/entrenar', label: 'Entrenar', icon: 'dumbbell', match: ['/entrenar'] },
  { to: '/comer', label: 'Comer', icon: 'food', match: ['/comer'] },
  { to: '/progreso', label: 'Progreso', icon: 'chart', match: ['/progreso'] },
  { to: '/mas', label: 'Más', icon: 'more', match: ['/mas'] },
];

export function Layout() {
  const settings = useSettings();
  const { pathname } = useLocation();
  return (
    <div className={`app${settings.privateMode ? ' private' : ''}`}>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <nav className="nav" aria-label="Principal">
        <div className="nav-brand" aria-hidden="true">
          <span className="logo">UB</span>
          <span className="brand-name">Ultra Build</span>
        </div>
        {TABS.map((t) => {
          const active = t.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
          return (
            <Link key={t.to} to={t.to} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
              <Icon name={t.icon} />
              <span>{t.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="app-main" id="contenido">
        <Outlet />
      </div>
    </div>
  );
}
