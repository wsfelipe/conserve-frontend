import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, WA_CONNECTOR_URL, type Professional } from '../lib';

type A = { id: string; starts_at: string; ends_at: string; status: 'pending' | 'confirmed' | 'cancelled'; clients: { name: string | null; phone: string } | null; services: { name: string } | null };
type View = 'month' | 'week' | 'day';
type Service = { id: string; name: string; duration_minutes: number };
const LABEL = { pending: 'Pendente', confirmed: 'Confirmado', cancelled: 'Cancelado' };
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOfWeek = (d: Date) => { const x = new Date(d); x.setDate(x.getDate() - x.getDay()); x.setHours(0, 0, 0, 0); return x; };
const dateKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const addDays = (d: Date, days: number) => { const x = new Date(d); x.setDate(x.getDate() + days); return x; };
const monthTitle = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).toLocaleLowerCase('pt-BR');
const dateTitle = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const appointmentDateTitle = (d: Date) => d.toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\bde ([a-zà-ú])/, (_match, initial: string) => `de ${initial.toLocaleUpperCase('pt-BR')}`);
const time = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const localDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const localDateTimeInput = (d: Date) => `${localDateInput(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function Appointments({ d }: { d: Professional; reload: () => void }) {
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const [list, setList] = useState<A[]>([]);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createMessage, setCreateMessage] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', serviceId: '', date: localDateInput(new Date()), time: '09:00' });
  const [active, setActive] = useState<A | null>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ startsAt: '', status: 'pending' as A['status'] });
  const [editMessage, setEditMessage] = useState('');

  useEffect(() => {
    supabase.from('services').select('id,name,duration_minutes').eq('professional_id', d.id).eq('offered', true).order('name')
      .then(({ data }) => setServices((data ?? []) as Service[]));
  }, [d.id]);

  useEffect(() => {
    if (!active) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setActive(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [active]);

  const bounds = useMemo(() => {
    if (view === 'month') {
      const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const start = startOfWeek(first);
      const end = addDays(start, 42);
      return { start, end };
    }
    if (view === 'week') { const start = startOfWeek(anchor); return { start, end: addDays(start, 7) }; }
    const start = new Date(anchor); start.setHours(0, 0, 0, 0);
    return { start, end: addDays(start, 1) };
  }, [anchor, view]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: queryError } = await supabase.from('appointments')
      .select('id,starts_at,ends_at,status,clients(name,phone),services(name)')
      .eq('professional_id', d.id).gte('starts_at', bounds.start.toISOString()).lt('starts_at', bounds.end.toISOString())
      .order('starts_at').limit(500);
    if (queryError) setError('Não foi possível carregar os agendamentos. Tente novamente.');
    setList((data ?? []) as unknown as A[]); setLoading(false);
  }, [d.id, bounds]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => list.filter((a) => {
    if (status !== 'all' && a.status !== status) return false;
    const needle = search.trim().toLocaleLowerCase('pt-BR');
    return !needle || `${a.clients?.name ?? ''} ${a.clients?.phone ?? ''} ${a.services?.name ?? ''}`.toLocaleLowerCase('pt-BR').includes(needle);
  }), [list, status, search]);
  const byDay = useMemo(() => {
    const map = new Map<string, A[]>();
    filtered.forEach((a) => { const key = dateKey(new Date(a.starts_at)); map.set(key, [...(map.get(key) ?? []), a]); });
    return map;
  }, [filtered]);
  const move = (direction: number) => setAnchor((current) => {
    const next = new Date(current);
    if (view === 'month') next.setMonth(next.getMonth() + direction);
    else next.setDate(next.getDate() + direction * (view === 'week' ? 7 : 1));
    return next;
  });
  const cancel = async (id: string) => {
    const { error: updateError } = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', id);
    if (updateError) setError('Não foi possível cancelar o agendamento.'); else void load();
  };
  const openAppointment = (a: A) => {
    setActive(a); setEditing(false); setEditMessage('');
    setEditForm({ startsAt: localDateTimeInput(new Date(a.starts_at)), status: a.status });
  };
  const saveAppointment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const startsAt = new Date(editForm.startsAt);
    if (Number.isNaN(startsAt.getTime())) { setEditMessage('Informe uma data e horário válidos.'); return; }
    const oldStart = new Date(active.starts_at).getTime();
    const duration = Math.max(new Date(active.ends_at).getTime() - oldStart, 30 * 60_000);
    const endsAt = new Date(startsAt.getTime() + duration);
    setSaving(true); setEditMessage('');
    const { error: updateError } = await supabase.from('appointments').update({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), status: editForm.status }).eq('id', active.id).eq('professional_id', d.id);
    setSaving(false);
    if (updateError) {
      setEditMessage(updateError.code === '23P01' ? 'Esse horário conflita com outro agendamento.' : 'Não foi possível salvar as alterações.');
      return;
    }
    setActive(null); void load();
  };
  const createAppointment = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setCreateMessage('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Sua sessão expirou. Entre novamente.');
      const startsAt = new Date(`${form.date}T${form.time}`);
      if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) throw new Error('Escolha uma data e horário futuros.');
      const response = await fetch(`${WA_CONNECTOR_URL}/appointments`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, phone: form.phone, serviceId: form.serviceId, startsAt: startsAt.toISOString() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Não foi possível criar o agendamento.');
      const created = result.data;
      setCreateMessage(created.googleSynced ? 'Agendamento criado e sincronizado com o Google Agenda.' : created.googleSyncError ? `Agendamento criado, mas a sincronização com o Google falhou: ${created.googleSyncError}` : 'Agendamento criado. Conecte o Google Agenda no Perfil para sincronizar.');
      setForm({ name: '', phone: '', serviceId: '', date: localDateInput(new Date()), time: '09:00' });
      void load();
    } catch (err) { setCreateMessage(err instanceof Error ? err.message : 'Não foi possível criar o agendamento.'); }
    finally { setSaving(false); }
  };
  const appointment = (a: A, compact = false) => <article className={`calendar-event ${a.status} ${compact ? 'compact' : ''}`} key={a.id} role="button" tabIndex={0} aria-label={`${a.clients?.name || 'Cliente sem nome'}, ${time(new Date(a.starts_at))}, ${a.services?.name || 'Serviço'}`} onClick={(event) => { event.stopPropagation(); openAppointment(a); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); openAppointment(a); } }}>
    <span className="event-time">{time(new Date(a.starts_at))}</span>
    <span className="event-copy"><strong>{a.clients?.name || 'Cliente sem nome'}</strong><small>{a.services?.name || 'Serviço'}{!compact && a.clients?.phone ? ` · ${a.clients.phone}` : ''}</small></span>
    {!compact && <span className={`event-status ${a.status}`}>{LABEL[a.status]}</span>}
    {!compact && a.status !== 'cancelled' && <button className="event-cancel" onClick={(event) => { event.stopPropagation(); void cancel(a.id); }} aria-label="Cancelar agendamento">×</button>}
  </article>;

  let heading = monthTitle(anchor);
  if (view === 'week') {
    const end = addDays(bounds.start, 6);
    heading = bounds.start.getMonth() === end.getMonth()
      ? `${bounds.start.getDate()}–${end.getDate()} de ${monthTitle(end)}`
      : `${bounds.start.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).toLocaleLowerCase('pt-BR')} – ${end.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).toLocaleLowerCase('pt-BR')}`;
  }
  if (view === 'day') heading = dateTitle(anchor);
  const monthStart = view === 'month' ? bounds.start : new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const monthDays = view === 'month' ? Array.from({ length: 42 }, (_, i) => addDays(monthStart, i)) : [];
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(bounds.start, i)) : [];
  const selectedAppointments = byDay.get(dateKey(anchor)) ?? [];

  return <section className="calendar-page">
    <div className="calendar-heading"><div><p className="eyebrow">Sua agenda</p><h1>Agendamentos</h1><p>Organize seus atendimentos por período.</p></div><div className="row calendar-actions"><button className="btn" onClick={() => { setShowCreate((current) => !current); setCreateMessage(''); }}>{showCreate ? 'Fechar' : '+ Agendar'}</button><button className="btn ghost calendar-refresh" onClick={() => void load()}>↻ <span>Atualizar</span></button></div></div>
    {showCreate && <form className="card appointment-create" onSubmit={(event) => void createAppointment(event)}><h2>Novo agendamento</h2><p>Agendamento manual para teste. Ele usa o mesmo fluxo seguro que poderá ser chamado pela IA.</p><div className="row"><div><label htmlFor="appointment-client">Nome do cliente</label><input id="appointment-client" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div><div><label htmlFor="appointment-phone">Telefone</label><input id="appointment-phone" required inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div></div><div className="row"><div><label htmlFor="appointment-service">Serviço</label><select id="appointment-service" required value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}><option value="">Selecione um serviço</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.duration_minutes} min</option>)}</select></div><div><label htmlFor="appointment-date">Data</label><input id="appointment-date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div><div><label htmlFor="appointment-time">Horário</label><input id="appointment-time" type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div></div>{createMessage && <p className="appointment-create-message" role="status">{createMessage}</p>}<button className="btn" disabled={saving || services.length === 0}>{saving ? 'Salvando…' : 'Salvar agendamento'}</button>{services.length === 0 && <small>Cadastre um serviço disponível antes de criar um agendamento.</small>}</form>}
    <div className="calendar-toolbar card">
      <div className="calendar-navigation"><button className="calendar-icon-btn" onClick={() => move(-1)} aria-label="Período anterior">‹</button><button className="calendar-icon-btn" onClick={() => move(1)} aria-label="Próximo período">›</button><button className="btn ghost today-btn" onClick={() => setAnchor(new Date())}>Hoje</button><h2>{heading}</h2></div>
      <div className="calendar-controls"><div className="view-switch" role="group" aria-label="Visualização da agenda">{(['month', 'week', 'day'] as View[]).map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item === 'month' ? 'Mês' : item === 'week' ? 'Semana' : 'Dia'}</button>)}</div></div>
      <div className="calendar-filters"><label className="calendar-search"><span>⌕</span><input aria-label="Buscar cliente ou serviço" placeholder="Buscar cliente ou serviço" value={search} onChange={(e) => setSearch(e.target.value)} /></label><select aria-label="Filtrar por status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Todos os status</option><option value="confirmed">Confirmados</option><option value="pending">Pendentes</option><option value="cancelled">Cancelados</option></select></div>
    </div>
    <div className="calendar-summary"><span><i className="legend-dot confirmed-dot" /> Confirmado</span><span><i className="legend-dot pending-dot" /> Pendente</span><span><i className="legend-dot cancelled-dot" /> Cancelado</span><strong>{filtered.length} {filtered.length === 1 ? 'agendamento' : 'agendamentos'}</strong></div>
    {error && <div className="calendar-error" role="alert">{error}</div>}
    {loading && <div className="calendar-loading">Carregando agenda…</div>}
    {!loading && view === 'month' && <div className="calendar-grid month-grid card">
      <div className="month-weekdays">{WEEKDAYS.map((day) => <div key={day}>{day}</div>)}</div>
      <div className="month-cells">{monthDays.map((day) => { const events = byDay.get(dateKey(day)) ?? []; const inMonth = day.getMonth() === anchor.getMonth(); return <button key={dateKey(day)} className={`month-cell ${inMonth ? '' : 'outside'} ${sameDay(day, new Date()) ? 'is-today' : ''} ${sameDay(day, anchor) ? 'is-selected' : ''}`} onClick={() => { setAnchor(day); setView('day'); }}><span className="month-date">{day.getDate()}</span><span className="month-events">{events.slice(0, 3).map((a) => appointment(a, true))}{events.length > 3 && <small className="more-events">+{events.length - 3} mais</small>}</span></button>; })}</div>
    </div>}
    {!loading && view === 'week' && <div className="week-grid card">{days.map((day) => { const events = byDay.get(dateKey(day)) ?? []; return <section key={dateKey(day)} className={`week-column ${sameDay(day, new Date()) ? 'is-today' : ''}`}><button className="week-day-heading" onClick={() => { setAnchor(day); setView('day'); }}><span>{WEEKDAYS[day.getDay()]}</span><strong>{day.getDate()}</strong></button><div className="week-events">{events.map((a) => appointment(a, true))}</div></section>; })}</div>}
    {!loading && view === 'day' && <div className="day-agenda card"><div className="day-agenda-date"><span className={sameDay(anchor, new Date()) ? 'today-number' : ''}>{anchor.getDate()}</span><div><strong>{anchor.toLocaleDateString('pt-BR', { weekday: 'long' })}</strong><small>{anchor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</small></div></div><div className="day-agenda-list">{selectedAppointments.length ? selectedAppointments.map((a) => <div className="day-agenda-row" key={a.id}><time>{time(new Date(a.starts_at))}</time>{appointment(a)}</div>) : <div className="calendar-empty"><span>☼</span><strong>Nenhum agendamento neste dia</strong><small>Experimente outro dia ou altere os filtros.</small></div>}</div></div>}
    {active && <div className="appointment-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setActive(null); }}><section className="appointment-modal" role="dialog" aria-modal="true" aria-labelledby="appointment-modal-title"><header className="appointment-modal-header"><div><p className="eyebrow">Detalhes do atendimento</p><h2 id="appointment-modal-title">{active.clients?.name || 'Cliente sem nome'}</h2></div><button className="appointment-modal-close" onClick={() => setActive(null)} aria-label="Fechar">×</button></header>
      {!editing ? <div className="appointment-modal-details"><div><span>Serviço</span><strong>{active.services?.name || 'Serviço não informado'}</strong></div><div><span>Telefone</span><strong>{active.clients?.phone || 'Não informado'}</strong></div><div><span>Data e horário</span><strong>{appointmentDateTitle(new Date(active.starts_at))}</strong></div><div><span>Status</span><strong className={`event-status ${active.status}`}>{LABEL[active.status]}</strong></div><div className="appointment-modal-actions"><button className="btn ghost" onClick={() => { setEditing(true); setEditMessage(''); }}>Editar agendamento</button>{active.status !== 'cancelled' && <button className="btn danger" onClick={() => { void cancel(active.id); setActive(null); }}>Cancelar agendamento</button>}</div></div>
      : <form className="appointment-edit-form" onSubmit={(event) => void saveAppointment(event)}><label htmlFor="edit-appointment-start">Data e horário</label><input id="edit-appointment-start" type="datetime-local" required value={editForm.startsAt} onChange={(event) => setEditForm({ ...editForm, startsAt: event.target.value })} /><label htmlFor="edit-appointment-status">Status</label><select id="edit-appointment-status" value={editForm.status} onChange={(event) => setEditForm({ ...editForm, status: event.target.value as A['status'] })}><option value="pending">Pendente</option><option value="confirmed">Confirmado</option><option value="cancelled">Cancelado</option></select>{editMessage && <p className="appointment-edit-message" role="alert">{editMessage}</p>}<div className="appointment-modal-actions"><button type="button" className="btn ghost" onClick={() => { setEditing(false); setEditMessage(''); }}>Voltar</button><button className="btn" disabled={saving}>{saving ? 'Salvando…' : 'Salvar alterações'}</button></div></form>}
    </section></div>}
  </section>;
}
