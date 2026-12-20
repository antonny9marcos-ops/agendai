-- Aplicado no Projeto_Agenda em 20/12/2026 (migração consentimento_avisos_lgpd)
-- Consentimento (LGPD / opt-in do WhatsApp oficial) para avisos de retorno e promoções.
alter table public.clientes
  add column if not exists aceita_avisos boolean not null default false,
  add column if not exists aceite_avisos_em timestamptz,
  add column if not exists aceite_avisos_origem text check (aceite_avisos_origem in ('link', 'app'));
-- agendar_publico ganhou o parâmetro p_aceite boolean default false (8º argumento):
-- só grava o aceite quando a pessoa marca a caixinha; desmarcada não apaga um aceite anterior.
