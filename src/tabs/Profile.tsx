import { useState } from 'react';
import { supabase, WA_CONNECTOR_URL, type Professional } from '../lib';
import { useToast } from '../Toast';

export default function Profile({ d, reload }: { d: Professional; reload: () => void }) {
  const [f, setF] = useState({ name: d.name, business_name: d.business_name, notify_email: d.notify_email ?? '' });
  const [googleLoading, setGoogleLoading] = useState(false);
  const showToast = useToast();
  const save = async () => {
    const { error } = await supabase.from('professionals').update(f).eq('id', d.id);
    if (error) showToast(error.message, 'error');
    else { showToast('Perfil salvo.', 'success'); reload(); }
  };
  const upload = async (file: File) => {
    const path = `${d.id}/avatar-${Date.now()}`;
    const up = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
    if (up.error) return showToast(up.error.message, 'error');
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from('professionals').update({ avatar_url: url }).eq('id', d.id);
    if (error) showToast(error.message, 'error');
    else { showToast('Foto de perfil atualizada.', 'success'); reload(); }
  };
  const connectGoogle = async () => {
    setGoogleLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Sua sessão expirou. Entre novamente.');
      const response = await fetch(`${WA_CONNECTOR_URL}/google-calendar/connect`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: d.google_connected ? 'disconnect' : 'connect' }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Não foi possível atualizar a conexão Google.');
      if (result.url) window.location.assign(result.url);
      else { showToast('Google Agenda desconectado.', 'success'); reload(); }
    } catch (error) { showToast(error instanceof Error ? error.message : 'Não foi possível atualizar a conexão Google.', 'error'); }
    finally { setGoogleLoading(false); }
  };
  return (
    <div className="card">
      <h2>Perfil</h2>
      <label htmlFor="foto">Foto de perfil</label><input id="foto" type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <label htmlFor="n">Seu nome</label><input id="n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label htmlFor="c">Nome do estabelecimento</label><input id="c" value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} />
      <label htmlFor="m">E-mail para avisos de agendamentos</label><input id="m" type="email" value={f.notify_email} onChange={(e) => setF({ ...f, notify_email: e.target.value })} />
      <button className="btn" onClick={save}>Salvar perfil</button>
      <div className="google-calendar-settings"><h2>Google Agenda</h2><p>{d.google_connected ? 'Sua agenda está conectada. Novos agendamentos serão enviados com a identificação Conserve.' : 'Conecte sua conta para sincronizar novos agendamentos.'}</p><button className={`btn ${d.google_connected ? 'ghost' : ''}`} disabled={googleLoading} onClick={() => void connectGoogle()}>{googleLoading ? 'Conectando…' : d.google_connected ? 'Desconectar Google Agenda' : 'Conectar Google Agenda'}</button></div>
    </div>
  );
}
