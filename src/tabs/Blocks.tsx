import { useEffect, useState } from 'react';
import { supabase, type Professional } from '../lib';
import { useToast } from '../Toast';
type B = { id: string; starts_at: string; ends_at: string; reason: string };
const show = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const showBlock = (block: B) => {
  const start = new Date(block.starts_at); const end = new Date(block.ends_at);
  const midnight = (date: Date) => date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0;
  if (midnight(start) && midnight(end)) {
    end.setDate(end.getDate() - 1);
    const dates = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
    return `${dates.format(start)} até ${dates.format(end)} · dia inteiro`;
  }
  return `${show(block.starts_at)} até ${show(block.ends_at)}`;
};

export default function Blocks({ d }: { d: Professional; reload: () => void }) {
  const [list, setList] = useState<B[]>([]);
  const [startDate, setStartDate] = useState(''); const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState(''); const [endTime, setEndTime] = useState('');
  const [allDay, setAllDay] = useState(false); const [r, setR] = useState('');
  const showToast = useToast();
  const load = () => supabase.from('blocks').select('*').eq('professional_id', d.id).gte('ends_at', new Date().toISOString()).order('starts_at').then(({ data }) => setList((data ?? []) as B[]));
  useEffect(() => { load(); }, []);
  const add = async () => {
    if (!startDate || !endDate) return showToast('Informe a data de início e fim.', 'warning');
    if (!allDay && (!startTime || !endTime)) return showToast('Informe a hora de início e fim.', 'warning');
    const startsAt = allDay ? new Date(`${startDate}T00:00:00`) : new Date(`${startDate}T${startTime}`);
    // A data final do dia inteiro é inclusiva; no banco, o fim fica à meia-noite do dia seguinte.
    const endDay = new Date(`${endDate}T00:00:00`);
    if (allDay) endDay.setDate(endDay.getDate() + 1);
    const endsAt = allDay ? endDay : new Date(`${endDate}T${endTime}`);
    if (Number.isNaN(+startsAt) || Number.isNaN(+endsAt) || endsAt <= startsAt) return showToast('O fim precisa ser depois do início.', 'warning');
    const { error } = await supabase.from('blocks').insert({ professional_id: d.id, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), reason: r });
    if (error) return showToast(error.message, 'error');
    showToast('Bloqueio adicionado.', 'success'); setStartDate(''); setEndDate(''); setStartTime(''); setEndTime(''); setAllDay(false); setR(''); load();
  };
  return (
    <div className="card">
      <h2>Períodos em que não atendo</h2><p>Férias, congressos, folgas. O bot não oferece horários nesses períodos.</p>
      <div className="row block-fields">
        <div><label htmlFor="bs-date">Data de início</label><input id="bs-date" type="date" value={startDate} onChange={(x) => setStartDate(x.target.value)} /></div>
        <div><label htmlFor="be-date">Data de fim</label><input id="be-date" type="date" value={endDate} onChange={(x) => setEndDate(x.target.value)} /></div>
        {!allDay && <>
        <div><label htmlFor="bs-time">Hora de início</label><input id="bs-time" type="time" value={allDay ? '' : startTime} disabled={allDay} onChange={(x) => setStartTime(x.target.value)} /></div>
        <div><label htmlFor="be-time">Hora de fim</label><input id="be-time" type="time" value={allDay ? '' : endTime} disabled={allDay} onChange={(x) => setEndTime(x.target.value)} /></div>
        <div><label htmlFor="br">Motivo (opcional)</label><input id="br" value={r} onChange={(x) => setR(x.target.value)} /></div>
        </>}
      </div>
      <label className="block-all-day" htmlFor="block-all-day"><input id="block-all-day" type="checkbox" checked={allDay} onChange={(x) => { const checked = x.target.checked; setAllDay(checked); if (checked) { setStartTime(''); setEndTime(''); } }} /><span className="custom-checkbox" aria-hidden="true" />Dia inteiro</label>
      <div style={{ margin: '.75rem 0' }}><button className="btn" onClick={add}>Adicionar bloqueio</button></div>
      {list.length === 0 && <p>Nenhum bloqueio futuro.</p>}
      {list.map((b) => (
        <div className="item" key={b.id}><div>{showBlock(b)}<small>{b.reason}</small></div>
          <button className="btn danger" onClick={async () => { await supabase.from('blocks').delete().eq('id', b.id); load(); }}>Remover</button></div>
      ))}
    </div>
  );
}
