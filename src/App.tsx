import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { WA_CONNECTOR_URL, supabase, type Professional } from './lib';
import downChevron from './assets/down-chevron.png';
import downChevronDark from './assets/down-chevron_darkmode.png';
import Login from './Login';
import Profile from './tabs/Profile';
import Hours from './tabs/Hours';
import Blocks from './tabs/Blocks';
import Services from './tabs/Services';
import Rules from './tabs/Rules';
import Knowledge from './tabs/Knowledge';
import Appointments from './tabs/Appointments';
import WhatsApp from './tabs/WhatsApp';
import Interactive from './tabs/Interactive';
import { useToast } from './Toast';

const TABS = [
  ['agendamentos', 'Agendamentos', Appointments], ['horarios', 'Horários', Hours], ['bloqueios', 'Bloqueios', Blocks],
  ['servicos', 'Serviços', Services], ['agenda', 'Regras', Rules], ['conhecimento', 'Conhecimento do bot', Knowledge],
  ['whatsapp', 'WhatsApp', WhatsApp], ['mensagens', 'Mensagens interativas', Interactive], ['perfil', 'Perfil', Profile],
] as const;

export default function App() {
  const showToast = useToast();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [d, setD] = useState<Professional | null>(null);
  const [waStatus, setWaStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');
  const [tab, setTab] = useState<string>('agendamentos');
  const [showWelcome, setShowWelcome] = useState(false);
  const [startHoursSetup, setStartHoursSetup] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDetailsElement>(null);
  const [theme, setTheme] = useState<'light' | 'dark' | null>(() => {
    const saved = localStorage.getItem('consultorio-theme');
    return saved === 'light' || saved === 'dark' ? saved : null;
  });
  const isDark = theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }, [theme]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const google = url.searchParams.get('google_calendar');
    if (!google) return;
    url.searchParams.delete('google_calendar');
    window.history.replaceState({}, '', url);
    setTab('perfil');
    showToast(google === 'connected' ? 'Google Agenda conectado.' : 'Não foi possível conectar o Google Agenda.', google === 'connected' ? 'success' : 'error');
  }, [showToast]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountRef.current?.contains(event.target)) setAccountOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, []);
  const load = async () => {
    if (!session) return setD(null);
    const { data } = await supabase.from('professionals').select('*').eq('id', session.user.id).single();
    setD(data as Professional);
    if (data) {
      const welcomeKey = `consultorio-onboarding-dismissed:${data.id}`;
      const { data: hours } = await supabase.from('working_hours').select('weekday').eq('professional_id', data.id).limit(1);
      if (!hours?.length && !localStorage.getItem(welcomeKey)) setShowWelcome(true);
    }
  };
  useEffect(() => { load(); }, [session?.user.id]);

  useEffect(() => {
    if (!d) return;
    let active = true;
    let checking = false;
    const checkConnection = async () => {
      if (checking) return;
      if (!d.wa_akg_session_id) {
        setWaStatus('disconnected');
        return;
      }
      checking = true;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const response = await fetch(`${WA_CONNECTOR_URL}/sessions/${encodeURIComponent(d.wa_akg_session_id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active) return;
        if (response.status === 404) {
          setWaStatus('disconnected');
        } else if (response.ok) {
          const result = await response.json() as { data?: { status?: string } };
          const status = result.data?.status;
          if (status === 'CONNECTED') setWaStatus('connected');
          else if (['DISCONNECTED', 'LOGGED_OUT', 'STOPPED'].includes(status ?? '')) setWaStatus('disconnected');
          else setWaStatus('checking');
        }
      } catch {
        // Keep the last known state during temporary network failures.
      } finally {
        checking = false;
      }
    };
    setWaStatus('checking');
    void checkConnection();
    const timer = window.setInterval(() => void checkConnection(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [d?.id, d?.wa_akg_session_id]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (!d) return null;
  const Active = TABS.find((t) => t[0] === tab)![2];
  const onboardingProps = tab === 'horarios' ? {
    autoStart: startHoursSetup,
    onAutoStarted: () => setStartHoursSetup(false),
    onSetupComplete: () => localStorage.setItem(`consultorio-onboarding-dismissed:${d.id}`, 'true'),
  } : {};
  return (
    <>
      <header className="app-header">
        <div className="nav-row">
          <nav className="tabs" role="tablist" aria-label="Navegação principal">
            <div className="tabs-inner">
              {TABS.filter(([id]) => id !== 'perfil').map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
            </div>
          </nav>
        <details ref={accountRef} className="account-menu" open={accountOpen} onToggle={(event) => setAccountOpen(event.currentTarget.open)}>
            <summary aria-label={`Conta de ${d.name || 'usuário'}`}>
              <span className={`wa-status-dot wa-status-${waStatus}`} role="img" aria-label={waStatus === 'connected' ? 'WhatsApp conectado' : waStatus === 'disconnected' ? 'WhatsApp desconectado' : 'Verificando conexão do WhatsApp'} title={waStatus === 'connected' ? 'WhatsApp conectado' : waStatus === 'disconnected' ? 'WhatsApp desconectado' : 'Verificando conexão do WhatsApp'} />
              {d.avatar_url ? <img className="avatar" src={d.avatar_url} alt="" /> : <span className="avatar">{(d.name || '?')[0]}</span>}
              <span className="account-copy"><strong>{d.name || 'Complete seu perfil'}</strong></span>
              <span className="account-chevron" aria-hidden="true"><img className="chevron-light" src={downChevron} alt="" /><img className="chevron-dark" src={downChevronDark} alt="" /></span>
            </summary>
            <div className="account-popover">
              <div className="account-popover-heading">Sua conta</div>
              <button onClick={() => { setTab('perfil'); setAccountOpen(false); }}>Perfil</button>
              <label className="account-theme-row" htmlFor="dark-mode-toggle"><span>Modo escuro</span><input id="dark-mode-toggle" type="checkbox" checked={isDark} onChange={(event) => { const next = event.target.checked ? 'dark' : 'light'; localStorage.setItem('consultorio-theme', next); setTheme(next); }} /></label>
              <div className="account-divider" />
              <button className="signout-action" onClick={() => supabase.auth.signOut()}>Sair da conta</button>
            </div>
          </details>
        </div>
      </header>
      <main className="shell"><Active d={d} reload={load} {...onboardingProps} /></main>
      {showWelcome && <div className="onboarding-backdrop" role="presentation"><section className="onboarding-welcome" role="dialog" aria-modal="true" aria-labelledby="onboarding-title"><span className="onboarding-kicker">Primeiros passos · 1 de 1</span><h1 id="onboarding-title">Vamos preparar seu consultório</h1><p>Comece definindo os dias e horários em que você atende. Depois, você pode configurar os serviços, conectar o WhatsApp e ajustar o restante do app.</p><div className="onboarding-preview"><span aria-hidden="true">◷</span><div><strong>Etapa inicial: horários</strong><small>Responda algumas perguntas para montar sua semana.</small></div></div><div className="onboarding-actions"><button className="btn ghost" onClick={() => { localStorage.setItem(`consultorio-onboarding-dismissed:${d.id}`, 'true'); setShowWelcome(false); }}>Agora não</button><button className="btn" onClick={() => { setShowWelcome(false); setTab('horarios'); setStartHoursSetup(true); }}>Começar</button></div></section></div>}
    </>
  );
}
