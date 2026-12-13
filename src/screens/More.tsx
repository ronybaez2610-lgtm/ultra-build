import { useNavigate } from 'react-router-dom';
import { Card, Screen, Toggle } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { useCtx, useProfile, useSettings, useSyncStatus } from '../state/data';
import { saveSettings } from '../lib/repo';
import { APP_VERSION } from '../config';

const ITEMS: { to: string; icon: IconName; title: string; sub: string }[] = [
  { to: '/mas/perfil', icon: 'user', title: 'Perfil', sub: 'Apodo, ciudad, zona horaria y objetivos' },
  { to: '/mas/metas', icon: 'target', title: 'Metas', sub: 'Proteína, agua y sueño' },
  { to: '/mas/horarios', icon: 'calendar', title: 'Horarios y bloques fijos', sub: 'Clases, futsal, trabajo, comidas y entrenamiento' },
  { to: '/mas/equipo', icon: 'dumbbell', title: 'Equipo', sub: 'Barra, discos, mancuernas y mochila' },
  { to: '/comer/alimentos', icon: 'book', title: 'Alimentos', sub: 'Tus alimentos y la lista paraguaya' },
  { to: '/mas/datos', icon: 'sync', title: 'Datos y sincronización', sub: 'Estado, exportar y cerrar sesión' },
];

export function More() {
  const nav = useNavigate();
  const settings = useSettings();
  const profile = useProfile();
  const ctx = useCtx();
  const sync = useSyncStatus();
  return (
    <Screen kicker="MÁS" title="Ajustes">
      <Card>
        <ul className="list menu">
          {ITEMS.map((i) => (
            <li key={i.to}>
              <button className="row-btn" onClick={() => nav(i.to)}>
                <Icon name={i.icon} />
                <span className="menu-text">
                  <strong>{i.title}</strong>
                  <small className="muted">{i.to === '/mas/datos' && (sync.pending || sync.failed) ? `${sync.pending + sync.failed} cambios sin sincronizar` : i.sub}</small>
                </span>
                <Icon name="right" size={18} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <Toggle
          label="Modo privado"
          hint="Oculta las cifras en pantalla, por ejemplo al mostrar el celular."
          checked={settings.privateMode}
          onChange={(v) => ctx && saveSettings(ctx.ownerId, { ...settings, privateMode: v })}
        />
      </Card>
      <p className="small muted center">
        Ultra Build {APP_VERSION} · Etapa 1 · {profile?.nickname ? `Cuenta de ${profile.nickname}` : 'Cuenta privada'}
      </p>
    </Screen>
  );
}
