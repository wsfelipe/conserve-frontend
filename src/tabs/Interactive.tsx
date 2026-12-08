import { useEffect, useState } from 'react';
import { supabase, WA_CONNECTOR_URL, type Professional } from '../lib';
import { useToast } from '../Toast';

type ButtonType = 'quick_reply' | 'cta_url' | 'cta_call' | 'cta_copy' | 'single_select';
type ClientOption = { id: string; name: string | null; phone: string };
type InteractiveButton = {
  uid: string;
  type: ButtonType;
  displayText: string;
  value: string;
  listTitle: string;
  optionsText: string;
};

const BUTTON_LABELS: Record<ButtonType, string> = {
  quick_reply: 'Resposta rápida',
  cta_url: 'Abrir URL',
  cta_call: 'Ligar',
  cta_copy: 'Copiar texto',
  single_select: 'Lista de opções',
};

function newButton(index: number): InteractiveButton {
  return {
    uid: `${Date.now()}-${index}`,
    type: 'quick_reply',
    displayText: `Opção ${index + 1}`,
    value: `opcao_${index + 1}`,
    listTitle: 'Escolha uma opção',
    optionsText: 'Opção 1\nOpção 2',
  };
}

function normalizePhone(value: string) {
  return value.trim().replace(/@s\.whatsapp\.net$/i, '').replace(/\D/g, '').replace(/^0+/, '');
}

function buildJid(value: string) {
  const phone = normalizePhone(value);
  return phone ? `${phone}@s.whatsapp.net` : '';
}

function isValidPhone(value: string) {
  const phone = normalizePhone(value);
  return phone.length >= 8 && phone.length <= 15;
}

export default function Interactive({ d }: { d: Professional; reload: () => void }) {
  const showToast = useToast();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedClient, setSelectedClient] = useState('');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [footer, setFooter] = useState('');
  const [buttons, setButtons] = useState<InteractiveButton[]>([]);
  const [sending, setSending] = useState(false);
  const [textMessage, setTextMessage] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    supabase.from('clients')
      .select('id,name,phone')
      .eq('professional_id', d.id)
      .order('name')
      .then(({ data, error }) => {
        if (error) showToast(`Não foi possível carregar os clientes: ${error.message}`, 'error');
        else setClients((data ?? []) as ClientOption[]);
      });
  }, [d.id, showToast]);

  const selectClient = (id: string) => {
    setSelectedClient(id);
    const client = clients.find((item) => item.id === id);
    setPhone(client?.phone ?? '');
  };

  const addButton = () => {
    if (buttons.length >= 10) return;
    setButtons((current) => [...current, newButton(current.length)]);
  };

  const updateButton = (uid: string, patch: Partial<InteractiveButton>) => {
    setButtons((current) => current.map((button) => button.uid === uid ? { ...button, ...patch } : button));
  };

  const changeButtonType = (button: InteractiveButton, type: ButtonType) => {
    const defaults: Partial<InteractiveButton> = type === 'quick_reply'
      ? { value: button.value || `opcao_${buttons.findIndex((item) => item.uid === button.uid) + 1}` }
      : type === 'cta_url'
        ? { value: button.value.startsWith('http') ? button.value : 'https://example.com' }
        : type === 'cta_call'
          ? { value: normalizePhone(button.value) }
          : type === 'cta_copy'
            ? { value: '' }
            : { listTitle: button.listTitle || 'Escolha uma opção', optionsText: button.optionsText || 'Opção 1\nOpção 2' };
    updateButton(button.uid, { type, ...defaults });
  };

  const removeButton = (uid: string) => {
    setButtons((current) => current.filter((button) => button.uid !== uid));
  };

  const validate = () => {
    const nextErrors: string[] = [];
    if (!d.wa_connected || !d.wa_akg_session_id) nextErrors.push('Conecte o WhatsApp antes de enviar uma mensagem.');
    if (!isValidPhone(phone)) nextErrors.push('Informe um telefone válido com DDI e pelo menos 8 dígitos.');
    if (!title.trim() && !body.trim()) nextErrors.push('Informe o título ou o corpo da mensagem.');
    if (buttons.length > 10) nextErrors.push('A mensagem pode ter no máximo 10 botões.');

    buttons.forEach((button, index) => {
      const label = `Botão ${index + 1}`;
      if (!button.displayText.trim()) nextErrors.push(`${label}: informe o rótulo.`);
      if (button.type === 'quick_reply' && !button.value.trim()) nextErrors.push(`${label}: informe o ID da resposta.`);
      if (button.type === 'cta_url') {
        try {
          const url = new URL(button.value);
          if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        } catch {
          nextErrors.push(`${label}: informe uma URL válida.`);
        }
      }
      if (button.type === 'cta_call' && normalizePhone(button.value).length < 8) nextErrors.push(`${label}: informe um telefone válido.`);
      if (button.type === 'cta_copy' && !button.value.trim()) nextErrors.push(`${label}: informe o texto a copiar.`);
      if (button.type === 'single_select') {
        if (!button.listTitle.trim()) nextErrors.push(`${label}: informe o título da lista.`);
        const options = button.optionsText.split('\n').map((option) => option.trim()).filter(Boolean);
        if (options.length === 0) nextErrors.push(`${label}: informe ao menos uma opção.`);
        if (options.length > 10) nextErrors.push(`${label}: a lista aceita no máximo 10 opções.`);
      }
    });
    setErrors(nextErrors);
    return nextErrors.length === 0;
  };

  const buildPayload = () => {
    const payloadButtons = buttons.map((button, index) => {
      if (button.type === 'quick_reply') return { type: button.type, displayText: button.displayText.trim(), id: button.value.trim() };
      if (button.type === 'cta_url') return { type: button.type, displayText: button.displayText.trim(), url: button.value.trim() };
      if (button.type === 'cta_call') return { type: button.type, displayText: button.displayText.trim(), phoneNumber: `+${normalizePhone(button.value)}` };
      if (button.type === 'cta_copy') return { type: button.type, displayText: button.displayText.trim(), copyCode: button.value.trim() };
      const options = button.optionsText.split('\n').map((option) => option.trim()).filter(Boolean);
      return {
        type: button.type,
        title: button.listTitle.trim(),
        sections: [{
          title: 'Opções',
          rows: options.map((option, optionIndex) => ({
            id: `opcao_${index + 1}_${optionIndex + 1}`,
            title: option,
            description: '',
          })),
        }],
      };
    });
    return { title: title.trim() || undefined, body: body.trim() || undefined, footer: footer.trim() || undefined, buttons: payloadButtons };
  };

  const send = async () => {
    if (sending || !validate()) return;
    setSending(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (error || !accessToken) throw new Error('Não foi possível obter a sessão atual do painel.');

      const sessionId = d.wa_akg_session_id!;
      const jid = buildJid(phone);
      const response = await fetch(`${WA_CONNECTOR_URL}/messages/${encodeURIComponent(sessionId)}/${encodeURIComponent(jid)}/interactive`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(buildPayload()),
      });

      const responseText = await response.text();
      let detail = responseText;
      try {
        const parsed = JSON.parse(responseText) as { message?: string; error?: string };
        detail = parsed.message || parsed.error || responseText;
      } catch {
        // Preserve a plain-text response as the error detail.
      }
      if (!response.ok) {
        if (response.status === 401) throw new Error(`O wa-connector recusou a autenticação do Supabase. ${detail}`);
        if (response.status === 403) throw new Error(`O wa-connector negou permissão para esta sessão. ${detail}`);
        throw new Error(detail || `Erro ${response.status} ao enviar a mensagem.`);
      }
      showToast('Mensagem interativa encaminhada. A exibição depende da versão do WhatsApp do destinatário.', 'info');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível enviar a mensagem.', 'error');
    } finally {
      setSending(false);
    }
  };

  const sendText = async () => {
    if (sending) return;
    if (!d.wa_connected || !d.wa_akg_session_id) return showToast('Conecte o WhatsApp antes de enviar uma mensagem.', 'error');
    if (!isValidPhone(phone)) return showToast('Informe um telefone válido com DDI e pelo menos 8 dígitos.', 'error');
    if (!textMessage.trim()) return showToast('Digite a mensagem de texto.', 'error');
    setSending(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (error || !accessToken) throw new Error('Não foi possível obter a sessão atual do painel.');
      const jid = buildJid(phone);
      const response = await fetch(`${WA_CONNECTOR_URL}/messages/${encodeURIComponent(d.wa_akg_session_id)}/${encodeURIComponent(jid)}/send`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { text: textMessage.trim() } }),
      });
      const responseText = await response.text();
      let detail = responseText;
      try { const parsed = JSON.parse(responseText) as { message?: string; error?: string }; detail = parsed.message || parsed.error || responseText; } catch { /* keep plain text */ }
      if (!response.ok) throw new Error(detail || `Erro ${response.status} ao enviar a mensagem.`);
      showToast('Mensagem enviada.', 'success');
      setTextMessage('');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível enviar a mensagem.', 'error');
    } finally { setSending(false); }
  };

  return (
    <div>
      <div className="card">
        <h2>Enviar mensagem de texto</h2>
        {!d.wa_connected && <p>Conecte o WhatsApp na aba dedicada antes de enviar mensagens.</p>}
        <label htmlFor="text-client">Cliente cadastrado</label>
        <select id="text-client" value={selectedClient} onChange={(event) => selectClient(event.target.value)}>
          <option value="">Selecione um cliente</option>
          {clients.map((client) => <option key={client.id} value={client.id}>{client.name || 'Sem nome'} — {client.phone}</option>)}
        </select>
        <label htmlFor="text-phone">Telefone de destino</label>
        <input id="text-phone" value={phone} onChange={(event) => { setSelectedClient(''); setPhone(event.target.value); }} placeholder="5511999999999" />
        <label htmlFor="text-message">Mensagem</label>
        <textarea id="text-message" value={textMessage} onChange={(event) => setTextMessage(event.target.value)} />
        <button className="btn" type="button" onClick={sendText} disabled={sending}>{sending ? 'Enviando...' : 'Enviar texto'}</button>
      </div>
      <div className="card">
        <h2>Enviar mensagem interativa</h2>
        {!d.wa_connected && <p>Conecte o WhatsApp na aba dedicada antes de enviar mensagens.</p>}

        <label htmlFor="interactive-client">Cliente cadastrado</label>
        <select id="interactive-client" value={selectedClient} onChange={(event) => selectClient(event.target.value)}>
          <option value="">Selecione um cliente</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>{client.name || 'Sem nome'} — {client.phone}</option>
          ))}
        </select>

        <label htmlFor="interactive-phone">Telefone de destino</label>
        <input
          id="interactive-phone"
          value={phone}
          onChange={(event) => { setSelectedClient(''); setPhone(event.target.value); }}
          placeholder="5511999999999"
        />

        {errors.length > 0 && (
          <div className="validation-errors" role="alert">
            {errors.map((error) => <div key={error}>{error}</div>)}
          </div>
        )}
      </div>

      <div className="interactive-layout">
        <div className="card interactive-editor">
          <h3>Mensagem</h3>
          <label htmlFor="interactive-title">Título</label>
          <input id="interactive-title" value={title} onChange={(event) => setTitle(event.target.value)} />

          <label htmlFor="interactive-body">Corpo</label>
          <textarea id="interactive-body" value={body} onChange={(event) => setBody(event.target.value)} />

          <label htmlFor="interactive-footer">Rodapé</label>
          <input id="interactive-footer" value={footer} onChange={(event) => setFooter(event.target.value)} />

          <div className="row interactive-buttons-heading">
            <h3>Botões</h3>
            <button className="btn fit" type="button" onClick={addButton} disabled={buttons.length >= 10}>
              Adicionar botão
            </button>
          </div>
          <small>{buttons.length}/10 botões</small>

          {buttons.map((button, index) => (
            <div className="interactive-button" key={button.uid}>
              <div className="row">
                <div>
                  <label htmlFor={`type-${button.uid}`}>Tipo {index + 1}</label>
                  <select id={`type-${button.uid}`} value={button.type} onChange={(event) => changeButtonType(button, event.target.value as ButtonType)}>
                    {Object.entries(BUTTON_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <button className="btn danger fit" type="button" onClick={() => removeButton(button.uid)}>Remover</button>
              </div>

              {button.type !== 'single_select' ? (
                <>
                  <label htmlFor={`label-${button.uid}`}>Rótulo</label>
                  <input id={`label-${button.uid}`} value={button.displayText} onChange={(event) => updateButton(button.uid, { displayText: event.target.value })} />
                  <label htmlFor={`value-${button.uid}`}>
                    {button.type === 'quick_reply' ? 'ID da resposta'
                      : button.type === 'cta_url' ? 'URL'
                        : button.type === 'cta_call' ? 'Telefone'
                          : 'Texto a copiar'}
                  </label>
                  <input
                    id={`value-${button.uid}`}
                    value={button.value}
                    onChange={(event) => updateButton(button.uid, { value: event.target.value })}
                    placeholder={button.type === 'cta_url' ? 'https://example.com' : undefined}
                  />
                </>
              ) : (
                <>
                  <label htmlFor={`list-title-${button.uid}`}>Título da lista</label>
                  <input id={`list-title-${button.uid}`} value={button.listTitle} onChange={(event) => updateButton(button.uid, { listTitle: event.target.value })} />
                  <label htmlFor={`options-${button.uid}`}>Opções (uma por linha)</label>
                  <textarea id={`options-${button.uid}`} value={button.optionsText} onChange={(event) => updateButton(button.uid, { optionsText: event.target.value })} />
                </>
              )}
            </div>
          ))}

          <button className="btn" type="button" onClick={send} disabled={sending}>
            {sending ? 'Enviando...' : 'Enviar mensagem'}
          </button>
        </div>

        <div className="card interactive-preview">
          <h3>Prévia</h3>
          <div className="whatsapp-bubble">
            {title.trim() && <strong className="bubble-title">{title}</strong>}
            {body.trim() && <div className="bubble-body">{body}</div>}
            {footer.trim() && <small className="bubble-footer">{footer}</small>}
            {buttons.map((button) => (
              <button className="bubble-action" type="button" key={button.uid}>
                {button.type === 'single_select' ? button.listTitle || 'Ver opções' : button.displayText || 'Botão'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
