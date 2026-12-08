import { useState } from 'react';
import { supabase } from './lib';
import { useToast } from './Toast';

export default function Login() {
  const [email, setEmail] = useState(''); const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [googleLoading, setGoogleLoading] = useState(false);
  const showToast = useToast();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = mode === 'in' ? await supabase.auth.signInWithPassword({ email, password: pass }) : await supabase.auth.signUp({ email, password: pass });
    if (r.error) showToast(r.error.message, 'error');
    else if (mode === 'up' && !r.data.session) showToast('Enviamos um e-mail para confirmar seu cadastro.', 'success');
  };
  const signInWithGoogle = async () => {
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) showToast(error.message, 'error');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível iniciar o login com Google.', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };
  return (
    <div className="center"><form className="card" onSubmit={submit}>
      <h2>{mode === 'in' ? 'Entrar no painel' : 'Criar conta'}</h2>
      <button type="button" className="btn ghost" style={{ width: '100%' }} onClick={signInWithGoogle} disabled={googleLoading}>{googleLoading ? 'Conectando...' : 'Continuar com Google'}</button>
      <label htmlFor="e">E-mail</label><input id="e" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="p">Senha</label><input id="p" type="password" minLength={8} required value={pass} onChange={(e) => setPass(e.target.value)} />
      <div className="row" style={{ marginTop: '1rem' }}>
        <button className="btn" type="submit">{mode === 'in' ? 'Entrar' : 'Criar conta'}</button>
        <button className="btn ghost" type="button" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Não tenho conta' : 'Já tenho conta'}</button>
      </div>
    </form></div>
  );
}
