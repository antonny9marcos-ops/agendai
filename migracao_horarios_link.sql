-- Horários do link no tempo de cada profissional (pedido do usuário em 30/12/2026).
-- Antes o link mostrava de 30 em 30 minutos. Agora a conta começa no primeiro horário da profissional e anda de
-- procedimento em procedimento (alongamento de 3 h: 08:00, 11:00, 14:00), recomeçando depois de cada atendimento ou curso marcado.
-- Aplicada no banco real em 30/12/2026 (migração horarios_link), depois de migracao_curso_inscricao.sql. O app não muda: o link e agendar_publico já usam horarios_livres.

-- A lista de antes (de negocios.intervalo_min em intervalo_min) continua só para a funcionária marcar na própria agenda.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.horarios_livres(text,uuid,date,uuid)'::regprocedure);
  n := replace(d, 'FUNCTION public.horarios_livres(', 'FUNCTION public.horarios_equipe(');
  if n = d or position('n.intervalo_min' in d) = 0 then raise exception 'horarios_livres mudou'; end if;
  execute n;
  d := pg_get_functiondef('public.marcar_na_minha_agenda(uuid,uuid,date,time,text,text)'::regprocedure);
  n := replace(d, 'public.horarios_livres(', 'public.horarios_equipe(');
  if n = d then raise exception 'marcar_na_minha_agenda mudou'; end if;
  execute n;
end $$;
revoke all on function public.horarios_equipe(text, uuid, date, uuid) from public, anon, authenticated;

create or replace function public.horarios_livres(p_slug text, p_servico uuid, p_dia date, p_profissional uuid default null)
returns table (horario time, profissional_id uuid)
language sql stable security definer set search_path to '' as $$
  with n as (
    select * from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa')
  ), s as (
    select sv.duracao_min from public.servicos sv join n on sv.negocio_id = n.id
    where sv.id = p_servico and sv.ativo
  ), pr as (
    select p.id, p_dia + coalesce(p.abre, n.abre) as abre, p_dia + coalesce(p.fecha, n.fecha) as fecha, n.fuso,
           make_interval(mins => greatest(coalesce((p.precos -> p_servico::text ->> 'dur')::int, s.duracao_min), 5)) as dur
    from public.profissionais p join n on p.negocio_id = n.id cross join s
    where p.ativo and (p_profissional is null or p.id = p_profissional)
      and (cardinality(p.servicos) = 0 or p_servico = any (p.servicos))
      and extract(dow from p_dia)::int = any (coalesce(nullif(p.dias, '{}'), n.dias_atendimento))
      and coalesce(p.abre, n.abre) < coalesce(p.fecha, n.fecha)
  ), vagos as (   -- expediente menos o que já está ocupado = períodos livres
    select pr.*, unnest(tsmultirange(tsrange(pr.abre, pr.fecha)) - coalesce((
      select range_agg(tsrange(o.ini at time zone pr.fuso, o.fim at time zone pr.fuso)) from (
        select a.inicio as ini, a.fim from public.agendamentos a
         where a.profissional_id = pr.id and a.status <> 'cancelado'
           and a.fim > (pr.abre at time zone pr.fuso) and a.inicio < (pr.fecha at time zone pr.fuso)
           and not (a.status = 'marcado' and a.sinal > 0 and a.sinal_em is null and a.sinal_avisado_em is null
                    and coalesce(a.sinal_ate <= now(), false))   -- sinal vencido não segura o horário
        union all
        select cd.inicio, cd.fim from public.curso_dias cd
         where cd.profissional_id = pr.id and cd.ativo
           and cd.fim > (pr.abre at time zone pr.fuso) and cd.inicio < (pr.fecha at time zone pr.fuso)
      ) o), '{}'::tsmultirange)) as v
    from pr
  )
  select g::time, vagos.id
  from vagos cross join lateral generate_series(lower(v), upper(v) - dur, dur) g
  where (g at time zone fuso) > now()
  order by 1, 2;
$$;
