import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AuthProvider, useAuth } from './state/auth';
import { useProfile } from './state/data';
import { ToastProvider } from './ui/toast';
import { Layout } from './ui/Layout';
import { Login } from './screens/Login';
import { Onboarding } from './screens/Onboarding';
import { Today } from './screens/Today';
import { DayStart } from './screens/DayStart';
import { Agenda } from './screens/Agenda';
import { Water } from './screens/Water';
import { Eat } from './screens/Eat';
import { MealForm } from './screens/MealForm';
import { FoodForm, Foods } from './screens/Foods';
import { Train } from './screens/Train';
import { Progress } from './screens/Progress';
import { More } from './screens/More';
import { BlockForm, DataSettings, EquipmentSettings, GoalsSettings, ProfileSettings, ScheduleSettings } from './screens/Settings';

function Splash() {
  return (
    <div className="splash" role="status" aria-label="Cargando">
      <span className="logo big">UB</span>
    </div>
  );
}

function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>Hay una versión nueva de Ultra Build.</span>
      <button onClick={() => void updateServiceWorker(true)}>Actualizar</button>
      <button onClick={() => setNeedRefresh(false)} aria-label="Después">
        Después
      </button>
    </div>
  );
}

function Gate() {
  const { status } = useAuth();
  const profile = useProfile();

  useEffect(() => {
    if (status === 'ready') void navigator.storage?.persist?.().catch(() => undefined);
  }, [status]);

  if (status === 'loading') return <Splash />;
  if (status === 'signed-out') return <Login />;
  if (profile === undefined) return <Splash />;
  const onboarded = !!profile?.onboarded_at;

  return (
    <Routes>
      <Route path="/bienvenida" element={onboarded ? <Navigate to="/hoy" replace /> : <Onboarding />} />
      {!onboarded ? (
        <Route path="*" element={<Navigate to="/bienvenida" replace />} />
      ) : (
        <Route element={<Layout />}>
          <Route path="/hoy" element={<Today />} />
          <Route path="/dia" element={<DayStart />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/agua" element={<Water />} />
          <Route path="/comer" element={<Eat />} />
          <Route path="/comer/nueva" element={<MealForm />} />
          <Route path="/comer/alimentos" element={<Foods />} />
          <Route path="/comer/alimento/nuevo" element={<FoodForm />} />
          <Route path="/comer/alimento/:id" element={<FoodForm />} />
          <Route path="/comer/:id" element={<MealForm />} />
          <Route path="/entrenar" element={<Train />} />
          <Route path="/progreso" element={<Progress />} />
          <Route path="/mas" element={<More />} />
          <Route path="/mas/perfil" element={<ProfileSettings />} />
          <Route path="/mas/metas" element={<GoalsSettings />} />
          <Route path="/mas/horarios" element={<ScheduleSettings />} />
          <Route path="/mas/bloque/:id" element={<BlockForm />} />
          <Route path="/mas/equipo" element={<EquipmentSettings />} />
          <Route path="/mas/datos" element={<DataSettings />} />
          <Route path="*" element={<Navigate to="/hoy" replace />} />
        </Route>
      )}
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <HashRouter>
          <UpdateBanner />
          <Gate />
        </HashRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
