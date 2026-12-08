import { useEffect, useRef, useState } from 'react';
import { WA_CONNECTOR_URL, supabase, type Professional } from '../lib';
import { useToast } from '../Toast';

type QrPayload = { success?: boolean; base64?: string };
type QrResponse = QrPayload & { data?: QrPayload };
const MAX_QR_ATTEMPTS = 60;
const QR_POLL_INTERVAL_MS = 2500;
const STATUS_POLL_INTERVAL_MS = 3000;

function responseMessage(status: number, detail: string) {
  const suffix = detail ? ` ${detail}` : '';
  switch (status) {
    case 401: return `O wa-connector recusou a autenticação do Supabase.${suffix}`;
    case 403: return `O wa-connector negou permissão para esta sessão.${suffix}`;
    default: return detail || `Erro ${status} ao conectar ao wa-connector.`;
  }
}

async function request(path: string, accessToken: string, method: 'GET' | 'POST' = 'GET', body?: object): Promise<Response> {
  try {
    return await fetch(`${WA_CONNECTOR_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('Conexão com o servidor perdida. Aguarde ou contate o suporte.');
  }
}

async function ensureOk(response: Response) {
  if (response.ok) return;
  const body = await response.text();
  let detail = body;
  try {
    const parsed = JSON.parse(body) as { message?: unknown; error?: unknown };
    const message = typeof parsed.message === 'string' ? parsed.message : parsed.error;
    if (typeof message === 'string') detail = message;
  } catch {
    // Keep the response body as-is when the server does not return JSON.
  }
  throw new Error(responseMessage(response.status, detail));
}

async function getQr(accessToken: string, sessionId: string): Promise<{ status: 'pending' | 'qr' | 'connected'; qr?: string }> {
  const response = await request(`/sessions/${encodeURIComponent(sessionId)}/qr`, accessToken);
  if (response.status === 400) return { status: 'connected' };
  if (response.status === 404) {
    const body = await response.clone().json().catch(() => null) as { message?: unknown } | null;
    if (typeof body?.message === 'string') await ensureOk(response);
    return { status: 'pending' };
  }
  await ensureOk(response);

  try {
    const result = await response.json() as QrResponse;
    const payload = result.data ?? result;
    if (payload.success !== true || !payload.base64) {
      throw new Error('O wa-connector retornou uma resposta de QR inválida.');
    }
    return { status: 'qr', qr: payload.base64 };
  } catch {
    throw new Error('O wa-connector retornou uma resposta de QR inválida.');
  }
}

async function waitForQr(accessToken: string, sessionId: string) {
  for (let attempt = 0; attempt < MAX_QR_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, QR_POLL_INTERVAL_MS));
    const result = await getQr(accessToken, sessionId);
    if (result.status !== 'pending') return result;
  }
  throw new Error('O wa-connector ainda não gerou o QR Code. Tente gerar novamente.');
}

export default function WhatsApp({ d, reload }: { d: Professional; reload: () => void }) {
  const [connected, setConnected] = useState(false);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(d.wa_akg_session_id);
  const showToast = useToast();
  const reloadRef = useRef(reload);

  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  useEffect(() => {
    if (!activeSessionId) return;

    let active = true;
    let lastStatus = '';
    let polling = false;
    const syncStatus = async () => {
      if (!active || polling) return;
      polling = true;
      try {
        const { data, error } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (error || !token) return;
        const response = await request(`/sessions/${encodeURIComponent(activeSessionId)}`, token);
        if (response.status === 404) {
          setConnected(false);
          setQr('');
          setActiveSessionId(null);
          const { error: saveError } = await supabase.from('professionals')
            .update({ wa_akg_session_id: null, wa_connected: false })
            .eq('id', d.id);
          if (saveError) showToast(`Sessão do WhatsApp não encontrada. Não foi possível limpar o vínculo antigo: ${saveError.message}`, 'error');
          else {
            showToast('Sessão do WhatsApp não encontrada. Conecte novamente para criar uma nova sessão.', 'error');
            reloadRef.current();
          }
          return;
        }
        if (!response.ok) return;
        const result = await response.json() as { data?: { status?: string } };
        const status = result.data?.status;
        if (!status || status === lastStatus) return;
        lastStatus = status;
        if (status === 'CONNECTED') {
          setConnected(true);
          setQr('');
          const { error: saveError } = await supabase.from('professionals').update({ wa_connected: true }).eq('id', d.id);
          if (saveError) showToast(`WhatsApp conectou, mas não foi possível salvar o estado: ${saveError.message}`, 'error');
          else reloadRef.current();
        } else if (['CONNECTING', 'SCAN_QR', 'DISCONNECTED', 'LOGGED_OUT', 'STOPPED'].includes(status)) {
          setConnected(false);
          if (status === 'LOGGED_OUT' || status === 'STOPPED') setQr('');
          const { error: saveError } = await supabase.from('professionals').update({ wa_connected: false }).eq('id', d.id);
          if (saveError) showToast(`Não foi possível atualizar o estado do WhatsApp: ${saveError.message}`, 'error');
          else reloadRef.current();
        }
      } catch {
        // A temporary network failure is retried on the next poll.
      } finally {
        polling = false;
      }
    };
    void syncStatus();
    const timer = window.setInterval(() => void syncStatus(), STATUS_POLL_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeSessionId, d.id, showToast]);

  const connect = async (regenerate = false) => {
    setBusy(true);
    setQr('');
    setConnected(false);
    showToast(regenerate ? 'Gerando um novo QR Code...' : 'Iniciando a conexão do WhatsApp...', 'info');
    try {
      const { data, error } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (error || !accessToken) {
        throw new Error('Não foi possível obter a sessão atual do painel. Atualize a página e tente novamente.');
      }

      let sessionId = d.wa_akg_session_id;
      if (!sessionId) {
        const createResponse = await request('/sessions', accessToken, 'POST', {
          name: d.business_name || d.name || 'Agendador de consultas',
        });
        await ensureOk(createResponse);
        const created = await createResponse.json() as { data?: { sessionId?: string } };
        if (!created.data?.sessionId) throw new Error('O wa-connector não retornou o ID da sessão criada.');
        sessionId = created.data.sessionId;
        const { error: saveError } = await supabase.from('professionals')
          .update({ wa_akg_session_id: sessionId, wa_connected: false })
          .eq('id', d.id);
        if (saveError) throw new Error(`Não foi possível salvar a sessão do WhatsApp: ${saveError.message}`);
      }
      setActiveSessionId(sessionId);

      if (regenerate) {
        const restartResponse = await request(`/sessions/${encodeURIComponent(sessionId)}/restart`, accessToken, 'POST');
        await ensureOk(restartResponse);
      } else {
        const result = await getQr(accessToken, sessionId);
        if (result.status === 'connected') {
          const { error: saveError } = await supabase.from('professionals')
            .update({ wa_connected: true })
            .eq('id', d.id);
          if (saveError) throw new Error(`WhatsApp conectado, mas não foi possível salvar o estado: ${saveError.message}`);
          setConnected(true);
          showToast('WhatsApp já está conectado.', 'success');
          reload();
          return;
        }

        if (result.status === 'qr') {
          setQr(result.qr || '');
          showToast('Escaneie o QR Code. Ele não será trocado automaticamente.', 'info');
          return;
        }

        const startResponse = await request(`/sessions/${encodeURIComponent(sessionId)}/start`, accessToken, 'POST');
        await ensureOk(startResponse);
        const { error: saveError } = await supabase.from('professionals')
          .update({ wa_connected: false })
          .eq('id', d.id);
        if (saveError) throw new Error(`Não foi possível atualizar o estado do WhatsApp: ${saveError.message}`);
      }

      const result = await waitForQr(accessToken, sessionId);
      if (result.status === 'connected') {
        const { error: saveError } = await supabase.from('professionals')
          .update({ wa_connected: true })
          .eq('id', d.id);
        if (saveError) throw new Error(`WhatsApp conectado, mas não foi possível salvar o estado: ${saveError.message}`);
        setConnected(true);
        showToast('WhatsApp já está conectado.', 'success');
        reload();
        return;
      }

      if (!result.qr) throw new Error('O wa-connector não retornou o QR Code.');
      setQr(result.qr);
      showToast('Escaneie o QR Code. Ele não será trocado automaticamente.', 'info');
    } catch (error) {
      setQr('');
      showToast(error instanceof Error ? error.message : 'Não foi possível conectar o WhatsApp.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (error || !accessToken) {
        throw new Error('Não foi possível obter a sessão atual do painel. Atualize a página e tente novamente.');
      }

      const sessionId = activeSessionId ?? d.wa_akg_session_id;
      if (!sessionId) throw new Error('Não foi possível encontrar a sessão do WhatsApp para desconectar.');

      const response = await request(`/sessions/${encodeURIComponent(sessionId)}/logout`, accessToken, 'POST');
      await ensureOk(response);
      setConnected(false);
      setQr('');

      const { error: saveError } = await supabase.from('professionals')
        .update({ wa_connected: false })
        .eq('id', d.id);
      if (saveError) {
        throw new Error(`WhatsApp desconectado, mas não foi possível salvar o estado: ${saveError.message}`);
      }

      showToast('WhatsApp desconectado.', 'success');
      reload();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível desconectar o WhatsApp.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h2>Conectar WhatsApp</h2>
      <p>Conecte a conta do WhatsApp ao wa-connector para habilitar o atendimento.</p>
      <div className="row">
        <button className="btn" onClick={() => connect()} disabled={busy || !!qr || connected}>
          {busy && !connected ? 'Conectando...' : connected ? 'WhatsApp conectado' : 'Conectar WhatsApp'}
        </button>
        {connected && (
          <button className="btn" onClick={disconnect} disabled={busy}>
            {busy ? 'Desconectando...' : 'Desconectar WhatsApp'}
          </button>
        )}
        {qr && !connected && (
          <button className="btn" onClick={() => connect(true)} disabled={busy}>
            {busy ? 'Gerando novo QR...' : 'Gerar novamente'}
          </button>
        )}
      </div>
      {qr && <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <p>Este QR Code permanece fixo. Se expirar, clique em “Gerar novamente”.</p>
        <img src={qr} alt="QR Code para conectar o WhatsApp" style={{ width: 'min(100%, 320px)' }} />
      </div>}
    </div>
  );
}
