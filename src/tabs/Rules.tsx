import { useState } from 'react';
import { supabase, type Professional } from '../lib';
import { useToast } from '../Toast';

const UNITS = [['min', 'minutos', 1], ['h', 'horas', 60], ['d', 'dias', 1440]] as const;
const split = (m: number) => (m % 1440 === 0 && m > 0 ? { v: m / 1440, u: 'd' } : m % 60 === 0 && m > 0 ? { v: m / 60, u: 'h' } : { v: m, u: 'min' });

export default function Rules({ d, reload }: { d: Professional; reload: () => void }) {
  const init = split(d.min_notice_minutes);
  const [v, setV] = useState(init.v); const [u, setU] = useState(init.u);
  const [slot, setSlot] = useState(d.slot_minutes); const [max, setMax] = useState(d.max_days_ahead);
  const showToast = useToast();
  const save = async () => {
    const mult = UNITS.find((x) => x[0] === u)![2];
    const { error } = await supabase.from('professionals').update({ min_notice_minutes: v * mult, slot_minutes: slot, max_days_ahead: max }).eq('id', d.id);
    if (error) showToast(error.message, 'error');
    else { showToast('Regras salvas.', 'success'); reload(); }
  };
  return (
    <div className="card">
      <h2>Regras de agendamento</h2>
      <label htmlFor="mv">Antecedência mínima para marcar</label>
      <div className="row"><input id="mv" type="number" min={0} value={v} onChange={(e) => setV(Number(e.target.value))} />
        <select aria-label="Unidade" value={u} onChange={(e) => setU(e.target.value as 'min')}>{UNITS.map((x) => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></div>
      <label htmlFor="sl">Intervalo entre horários oferecidos (min)</label><input id="sl" type="number" min={5} step={5} value={slot} onChange={(e) => setSlot(Number(e.target.value))} />
      <label htmlFor="mx">Agendar até quantos dias à frente</label><input id="mx" type="number" min={1} value={max} onChange={(e) => setMax(Number(e.target.value))} />
      <div style={{ marginTop: '1rem' }}><button className="btn" onClick={save}>Salvar regras</button></div>
    </div>
  );
}
