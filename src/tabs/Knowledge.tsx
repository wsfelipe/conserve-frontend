import { useEffect, useState } from 'react';
import { supabase, type Professional } from '../lib';
import { useToast } from '../Toast';
type K = { id: string; title: string; content: string };

export default function Knowledge({ d, reload }: { d: Professional; reload: () => void }) {
  const [about, setAbout] = useState(d.about); const [list, setList] = useState<K[]>([]);
  const [t, setT] = useState(''); const [c, setC] = useState('');
  const showToast = useToast();
  const load = () => supabase.from('knowledge_items').select('*').eq('professional_id', d.id).order('title').then(({ data }) => setList((data ?? []) as K[]));
  useEffect(() => { load(); }, []);
  return (
    <>
      <div className="card">
        <h2>Sobre o estabelecimento</h2><p>Endereço, formas de pagamento, políticas, acessibilidade e outras informações úteis.</p>
        <textarea aria-label="Sobre o estabelecimento" value={about} onChange={(e) => setAbout(e.target.value)} />
        <div style={{ marginTop: '.75rem' }}><button className="btn" onClick={async () => {
          const { error } = await supabase.from('professionals').update({ about }).eq('id', d.id);
          if (error) showToast(error.message, 'error');
          else { showToast('Informações salvas.', 'success'); reload(); }
        }}>Salvar</button></div>
      </div>
      <div className="card">
        <h2>Respostas para perguntas frequentes</h2><p>O bot responde dúvidas só com base no que você escrever aqui. Ele não inventa informações nem recomendações profissionais.</p>
        <label htmlFor="kt">Pergunta ou tema</label><input id="kt" value={t} onChange={(e) => setT(e.target.value)} placeholder="Ex.: Quais serviços estão disponíveis?" />
        <label htmlFor="kc">Resposta</label><textarea id="kc" value={c} onChange={(e) => setC(e.target.value)} />
        <div style={{ margin: '.75rem 0' }}><button className="btn" onClick={async () => { if (!t.trim() || !c.trim()) return; await supabase.from('knowledge_items').insert({ professional_id: d.id, title: t, content: c }); setT(''); setC(''); load(); }}>Adicionar resposta</button></div>
        {list.map((k) => (
          <div className="item" key={k.id}><div><strong>{k.title}</strong><small>{k.content.slice(0, 140)}</small></div>
            <button className="btn danger" onClick={async () => { await supabase.from('knowledge_items').delete().eq('id', k.id); load(); }}>Remover</button></div>
        ))}
      </div>
    </>
  );
}
