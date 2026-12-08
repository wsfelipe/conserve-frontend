import { useEffect, useState } from 'react';
import { supabase, type Professional } from '../lib';
type S = { id: string; name: string; description: string; duration_minutes: number; offered: boolean };

export default function Services({ d }: { d: Professional; reload: () => void }) {
  const [list, setList] = useState<S[]>([]);
  const [n, setN] = useState(''); const [dur, setDur] = useState(30); const [desc, setDesc] = useState(''); const [offered, setOffered] = useState(true);
  const load = () => supabase.from('services').select('*').eq('professional_id', d.id).order('name').then(({ data }) => setList((data ?? []) as S[]));
  useEffect(() => { load(); }, []);
  const add = async () => { if (!n.trim()) return; await supabase.from('services').insert({ professional_id: d.id, name: n.trim(), duration_minutes: dur, description: desc, offered }); setN(''); setDesc(''); load(); };
  return (
    <div className="card">
      <h2>Serviços oferecidos</h2><p>O bot só agenda serviços marcados como disponíveis. Os demais serão informados como indisponíveis.</p>
      <div className="row">
        <div><label htmlFor="sn">Serviço</label><input id="sn" value={n} onChange={(e) => setN(e.target.value)} placeholder="Nome do serviço" /></div>
        <div><label htmlFor="sd">Duração (min)</label><input id="sd" type="number" min={10} step={5} value={dur} onChange={(e) => setDur(Number(e.target.value))} /></div>
        <div><label htmlFor="so">Disponível?</label><select id="so" value={String(offered)} onChange={(e) => setOffered(e.target.value === 'true')}><option value="true">Sim</option><option value="false">Não</option></select></div>
      </div>
      <label htmlFor="sx">Descrição para o cliente (opcional)</label><input id="sx" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <div style={{ margin: '.75rem 0' }}><button className="btn" onClick={add}>Adicionar</button></div>
      {list.map((s) => (
        <div className="item" key={s.id}>
          <div>{s.name} <span className={s.offered ? 'pill' : 'pill cancelled'}>{s.offered ? 'Disponível' : 'Indisponível'}</span><small>{s.duration_minutes} min {s.description && `· ${s.description}`}</small></div>
          <div className="row" style={{ flex: '0 0 auto' }}>
            <button className="btn ghost" onClick={async () => { await supabase.from('services').update({ offered: !s.offered }).eq('id', s.id); load(); }}>Alternar</button>
            <button className="btn danger" onClick={async () => { await supabase.from('services').delete().eq('id', s.id); load(); }}>Remover</button>
          </div>
        </div>
      ))}
    </div>
  );
}
