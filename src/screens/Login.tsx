import { useState, type FormEvent } from 'react';
import { useAuth } from '../state/auth';
import { Button, TextInput, Notice } from '../ui/components';

export function Login() {
  const { login } = useAuth();
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user.trim() || !pass) {
      setError('Escribí tu usuario y tu contraseña.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(user, pass);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login-hero">
        <span className="logo big">UB</span>
        <h1>
          Ultra
          <br />
          Build
        </h1>
        <p>Tu día, a tu ritmo.</p>
      </div>
      <form className="card login-card" onSubmit={submit} noValidate>
        <TextInput label="Usuario" value={user} onChange={setUser} placeholder="lolo" autoComplete="username" />
        <TextInput label="Contraseña" value={pass} onChange={setPass} type="password" autoComplete="current-password" />
        {error && <Notice tone="review">{error}</Notice>}
        <Button variant="primary" block disabled={busy} type="submit">
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
        <p className="muted small">Esta app es privada: solo la cuenta creada desde el panel de Supabase puede entrar.</p>
      </form>
    </div>
  );
}
