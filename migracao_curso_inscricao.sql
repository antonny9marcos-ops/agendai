-- Pagamento da inscrição do curso (29/12/2026). Aplicar depois de migracao_cursos.sql, antes de publicar a agendai-v44.
-- A inscrição é uma parte do valor combinado com o aluno; a marca só serve para mostrar o que ela foi.
alter table public.curso_pagamentos add column if not exists inscricao boolean not null default false;
-- cada aluno tem uma inscrição só
create unique index if not exists curso_pagamentos_uma_inscricao on public.curso_pagamentos (aluno_id) where inscricao;
