import { useEffect, useState } from 'react';
import { supabase, WEEKDAYS, type Professional } from '../lib';
import { useToast } from '../Toast';

type W = { weekday: number; start_time: string; end_time: string };
type Schedule = { start: string; end: string; break: boolean; breakStart: string; breakEnd: string };
const emptySchedule = (): Schedule => ({ start: '08:00', end: '18:00', break: false, breakStart: '12:00', breakEnd: '13:00' });

export default function Hours({ d, autoStart = false, onAutoStarted, onSetupComplete }: { d: Professional; reload: () => void; autoStart?: boolean; onAutoStarted?: () => void; onSetupComplete?: () => void }) {
  const [w, setW] = useState<W[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [step, setStep] = useState(1);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [sameHours, setSameHours] = useState(true);
  const [common, setCommon] = useState<Schedule>(emptySchedule);
  const [custom, setCustom] = useState<Record<number, Schedule>>({});
  const [saving, setSaving] = useState(false);
  const showToast = useToast();

  useEffect(() => {
    let active = true;
    setLoaded(false);
    supabase.from('working_hours').select('weekday,start_time,end_time').eq('professional_id', d.id).then(({ data }) => {
      if (!active) return;
      setW((data ?? []).map((x) => ({ ...x, start_time: x.start_time.slice(0, 5), end_time: x.end_time.slice(0, 5) })));
      setLoaded(true);
    });
    return () => { active = false; };
  }, [d.id]);
  useEffect(() => {
    if (autoStart && loaded) {
      setStep(1);
      setWizard(true);
      onAutoStarted?.();
    }
  }, [autoStart, loaded, onAutoStarted]);

  const set = (i: number, k: keyof W, v: string) => setW((current) => current.map((x, j) => (j === i ? { ...x, [k]: k === 'weekday' ? Number(v) : v } : x)));
  const openWizard = () => {
    setDays([...new Set(w.map((x) => x.weekday))].sort((a, b) => a - b).length ? [...new Set(w.map((x) => x.weekday))].sort((a, b) => a - b) : [1, 2, 3, 4, 5]);
    setStep(1);
    setWizard(true);
  };
  const toggleDay = (day: number) => setDays((current) => current.includes(day) ? current.filter((x) => x !== day) : [...current, day].sort((a, b) => a - b));
  const changeCustom = (day: number, key: keyof Schedule, value: string | boolean) => setCustom((current) => ({ ...current, [day]: { ...(current[day] ?? emptySchedule()), [key]: value } }));
  const scheduleRows = (schedule: Schedule, weekday: number): W[] => schedule.break
    ? [{ weekday, start_time: schedule.start, end_time: schedule.breakStart }, { weekday, start_time: schedule.breakEnd, end_time: schedule.end }]
    : [{ weekday, start_time: schedule.start, end_time: schedule.end }];
  const validSchedule = (schedule: Schedule) => schedule.start < schedule.end && (!schedule.break || (schedule.start < schedule.breakStart && schedule.breakStart < schedule.breakEnd && schedule.breakEnd < schedule.end));

  const save = async (next = w, closeWizard = false) => {
    if (next.some((x) => x.end_time <= x.start_time)) return showToast('O fim precisa ser depois do início.', 'warning');
    setSaving(true);
    const { error: deleteError } = await supabase.from('working_hours').delete().eq('professional_id', d.id);
    if (deleteError) { setSaving(false); return showToast(deleteError.message, 'error'); }
    const { error } = next.length
      ? await supabase.from('working_hours').insert(next.map((x) => ({ ...x, professional_id: d.id })))
      : { error: null };
    setSaving(false);
    if (error) showToast(error.message, 'error');
    else {
      setW(next);
      showToast('Horários salvos.', 'success');
      if (closeWizard) { setWizard(false); onSetupComplete?.(); }
    }
  };
  const applyWizard = () => {
    if (!days.length) return showToast('Selecione pelo menos um dia de atendimento.', 'warning');
    const schedules = sameHours ? days.map((day) => [day, common] as const) : days.map((day) => [day, custom[day] ?? emptySchedule()] as const);
    if (schedules.some(([, schedule]) => !validSchedule(schedule))) return showToast('Confira os horários: o fim deve ser depois do início e a pausa precisa ficar dentro do expediente.', 'warning');
    void save(schedules.flatMap(([day, schedule]) => scheduleRows(schedule, day)), true);
  };

  return <>
    <div className="card hours-card">
      <div className="hours-heading"><div><h2>Sua rotina semanal</h2><p>Revise ou ajuste os horários que o assistente montou.</p></div><button type="button" className="btn" disabled={!loaded} onClick={openWizard}>Configurar com perguntas</button></div>
      {!loaded && <p role="status">Carregando horários…</p>}
      {loaded && WEEKDAYS.map((name, wd) => (
        <div className="day" key={wd}><strong>{name}</strong>
          <div className="wins">
            {w.map((x, i) => x.weekday === wd && (
              <div className="row" key={`${wd}-${i}`}>
                <input aria-label={`${name} início`} type="time" value={x.start_time} onChange={(e) => set(i, 'start_time', e.target.value)} />
                <input aria-label={`${name} fim`} type="time" value={x.end_time} onChange={(e) => set(i, 'end_time', e.target.value)} />
                <button type="button" className="btn danger fit" onClick={() => setW((current) => current.filter((_, j) => j !== i))}>Remover</button>
              </div>
            ))}
            <button type="button" className="btn ghost fit" onClick={() => setW((current) => [...current, { weekday: wd, start_time: '08:00', end_time: '12:00' }])}>Adicionar período</button>
          </div>
        </div>
      ))}
      {loaded && <div className="hours-save"><button type="button" className="btn" disabled={saving} onClick={() => void save()}>{saving ? 'Salvando…' : 'Salvar alterações'}</button></div>}
    </div>

    {wizard && <div className="hours-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setWizard(false); }}>
      <section className="hours-modal" role="dialog" aria-modal="true" aria-labelledby="hours-wizard-title">
        <div className="hours-modal-top"><span>Passo {step} de 2</span><button type="button" className="hours-modal-close" aria-label="Fechar" onClick={() => setWizard(false)}>×</button></div>
        <h2 id="hours-wizard-title">Vamos montar sua semana</h2>
        {step === 1 ? <>
          <p>Quais dias você atende?</p>
          <div className="hours-day-picker">{WEEKDAYS.map((name, day) => <button type="button" key={day} aria-pressed={days.includes(day)} className={days.includes(day) ? 'selected' : ''} onClick={() => toggleDay(day)}>{name.slice(0, 3)}</button>)}</div>
          <fieldset className="hours-choice"><legend>Seu horário é igual nesses dias?</legend>
            <label><input type="radio" name="same-hours" checked={sameHours} onChange={() => setSameHours(true)} /> Sim, é igual</label>
            <label><input type="radio" name="same-hours" checked={!sameHours} onChange={() => setSameHours(false)} /> Não, varia por dia</label>
          </fieldset>
          <div className="hours-modal-actions"><button type="button" className="btn" disabled={!days.length} onClick={() => setStep(2)}>Continuar</button></div>
        </> : <>
          <p>{sameHours ? `Qual horário você atende de ${days.map((day) => WEEKDAYS[day].slice(0, 3)).join(', ')}?` : 'Defina o horário de cada dia selecionado.'}</p>
          {sameHours ? <ScheduleFields value={common} onChange={(key, value) => setCommon((current) => ({ ...current, [key]: value }))} /> : <div className="hours-custom-list">{days.map((day) => <div className="hours-custom-day" key={day}><strong>{WEEKDAYS[day]}</strong><ScheduleFields value={custom[day] ?? emptySchedule()} onChange={(key, value) => changeCustom(day, key, value)} /></div>)}</div>}
          <div className="hours-modal-actions"><button type="button" className="btn ghost" onClick={() => setStep(1)}>Voltar</button><button type="button" className="btn" disabled={saving} onClick={applyWizard}>{saving ? 'Salvando…' : 'Salvar semana'}</button></div>
        </>}
      </section>
    </div>}
  </>;
}

function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (key: keyof Schedule, value: string | boolean) => void }) {
  return <div className="schedule-fields">
    <div className="schedule-time-row"><label>Começa<input type="time" value={value.start} onChange={(e) => onChange('start', e.target.value)} /></label><label>Termina<input type="time" value={value.end} onChange={(e) => onChange('end', e.target.value)} /></label></div>
    <label className="hours-break-toggle"><input type="checkbox" checked={value.break} onChange={(e) => onChange('break', e.target.checked)} /> Tenho uma pausa</label>
    {value.break && <div className="schedule-time-row"><label>Pausa começa<input type="time" value={value.breakStart} onChange={(e) => onChange('breakStart', e.target.value)} /></label><label>Volto às<input type="time" value={value.breakEnd} onChange={(e) => onChange('breakEnd', e.target.value)} /></label></div>}
  </div>;
}
