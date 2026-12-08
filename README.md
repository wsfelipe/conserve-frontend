# Agenda AI

Painel React/Vite para profissionais e serviços, com Supabase para autenticação e dados de agenda. O projeto `wa-connector` é o único serviço de WhatsApp usado pelo painel; `wa-akg` é apenas referência de contratos existentes.

## Integração WhatsApp

- `VITE_WA_CONNECTOR_URL` aponta diretamente para a API do `wa-connector`, incluindo `/api` (por exemplo `https://wa-connector.example/api`).
- O front usa Supabase Auth e envia o access token do usuário ao connector. Rotas de WhatsApp verificam a propriedade da sessão; as rotas de agenda usam o UUID Supabase autenticado como `professional_id`. `SUPABASE_URL` no connector deve apontar ao mesmo projeto Supabase que autentica o painel.
- `CORS_ORIGINS` no connector deve listar as origens exatas do painel. CORS não substitui autenticação.
- A coluna legada `professionals.wa_akg_session_id` é mantida para compatibilidade, mas identifica a sessão no `wa-connector`. O ID estável é o ID UUID do profissional.
- Conexão, QR, estado e credenciais são administrados pelo `wa-connector`; o navegador nunca recebe chaves de serviço ou service-role.
- A aba Mensagens envia texto e compõe resposta rápida, lista, link, chamada ou código de cópia. O backend usa Native Flow do Baileys 7 e rejeita tipos/campos que não consegue enviar.

## Recebimento de mensagens

Quando um cliente envia algo ao número conectado, o próprio WhatsApp entrega a conversa à conta e o `wa-connector` recebe o evento. O Supabase não encaminha nem armazena essas mensagens. O painel não mantém histórico de conversas.

## Configuração e execução

1. Configure o Supabase e aplique apenas as migrations existentes `001_init.sql`, `002_wa_akg.sql` e `003_wa_akg_schema_cache.sql` em ordem. Não é necessária migration adicional para mensagens WhatsApp.
2. Copie `.env.example` para `apps/web/.env` e preencha `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_WA_CONNECTOR_URL`. As variáveis `VITE_*` são públicas; use apenas a chave anon/public do Supabase.
3. Configure o connector com `SUPABASE_URL`, a chave service-role apenas no servidor e `CORS_ORIGINS` com a origem do painel. Nenhuma Edge Function ou URL de webhook do Supabase é necessária para conectar o WhatsApp ou enviar mensagens.
4. Inicie a aplicação web com `cd apps/web && npm install && npm run dev`. Inicie o `wa-connector` em um processo persistente.

## Agendamentos e Google Agenda

- A aba Agendamentos tem o botão **Agendar** para criar manualmente um compromisso de teste. O cliente é criado/atualizado pelo telefone e o horário usa a duração cadastrada para o serviço.
- O formulário chama a rota autenticada `POST /api/appointments` do `wa-connector`, que salva cliente/agendamento com a chave de serviço do servidor. Um fluxo de IA poderá reutilizar a mesma rota no contexto do profissional autenticado.
- Em Perfil, conecte o Google Agenda. No Google Cloud, habilite a Google Calendar API e configure a tela de consentimento OAuth. Cadastre como URI de redirecionamento a URL pública do connector terminada em `/api/google-calendar/callback`.
- Configure no `wa-connector` os secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (callback acima) e `APP_URL` (origem pública do painel), além das variáveis Supabase que o serviço já usa. Não é necessária Edge Function do Supabase.
- Eventos criados aparecem no calendário `primary` com título e descrição identificando **Conserve** e cor verde. O Google Agenda não oferece tags personalizadas para eventos.
- A gravação no banco é mantida mesmo se a API do Google falhar, e a tela informa a falha. Nesse caso, o agendamento fica salvo no painel e precisa de nova sincronização; não há rotina automática de repetição ainda. Eventos sincronizados salvam seu `google_event_id` no agendamento.

Não coloque `SERVICE_API_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` em variáveis `VITE_*`, no navegador ou em repositórios.

## Outros limites do produto

- Cancelar um agendamento altera o registro, sem enviar aviso ao cliente.
- `clients.human_takeover` pode ser usado futuramente pelo serviço de atendimento para silenciar automação.
- O painel oferece envio manual, sem salvar histórico de mensagens; não implementa sozinho regras de agendamento conversacional nem automação com IA.
- LGPD: ainda faltam política de privacidade, retenção e exclusão de dados.
