-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 03: DEUDAS
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- 1) Las deudas (Addi, Sistecrédito, un amigo…)
create table if not exists deudas (
  id            bigserial primary key,
  nombre        text not null,
  tipo          text not null default 'entidad' check (tipo in ('entidad', 'persona')),
  icono         text,
  claves        text[] not null default '{}',     -- cómo aparece en el SMS (ej: ADDI), para reconocer los pagos
  saldo         numeric(14, 2) not null default 0, -- lo que se debía en "saldo_desde"
  saldo_desde   timestamptz not null default now(),
  cuota         numeric(14, 2),                    -- valor de la cuota (si tiene)
  proximo_pago  date,                              -- fecha del próximo pago (si tiene)
  nota          text,
  orden         int not null default 0,
  creado_en     timestamptz not null default now()
);

-- 2) Las compras dentro de una deuda (ej: las 3 compras de Addi)
create table if not exists deuda_compras (
  id              bigserial primary key,
  deuda_id        bigint not null references deudas (id) on delete cascade,
  nombre          text not null,
  valor           numeric(14, 2),
  cuotas_total    int not null default 1 check (cuotas_total >= 1),
  cuotas_pagadas  int not null default 0 check (cuotas_pagadas >= 0),
  creado_en       timestamptz not null default now()
);

-- 3) Cada abono queda unido a su deuda
alter table movimientos add column if not exists deuda_id bigint references deudas (id) on delete set null;
create index if not exists movimientos_deuda_idx on movimientos (deuda_id);

-- 4) Preferencias de la app (ej: cuánto quieres pagar de deudas al mes)
create table if not exists preferencias (
  clave  text primary key,
  valor  jsonb
);

-- 5) Categoría especial para los abonos a deudas
alter table categorias add column if not exists especial text;
create unique index if not exists categorias_especial_idx on categorias (especial) where especial is not null;
insert into categorias (nombre, ambito, tipo, icono, orden, especial)
select 'Abonos a deudas', 'personal', 'gasto', '💳', 9, 'deudas'
where not exists (select 1 from categorias where especial = 'deudas');

-- 6) Seguridad: solo la dueña
alter table deudas         enable row level security;
alter table deuda_compras  enable row level security;
alter table preferencias   enable row level security;
drop policy if exists solo_duena on deudas;
drop policy if exists solo_duena on deuda_compras;
drop policy if exists solo_duena on preferencias;
create policy solo_duena on deudas        for all to authenticated using (es_duena()) with check (es_duena());
create policy solo_duena on deuda_compras for all to authenticated using (es_duena()) with check (es_duena());
create policy solo_duena on preferencias  for all to authenticated using (es_duena()) with check (es_duena());
grant select, insert, update, delete on deudas, deuda_compras, preferencias to authenticated;
grant usage on sequence deudas_id_seq, deuda_compras_id_seq to authenticated;

-- 7) Para el recordatorio de MacroDroid: cuántas deudas tienen pago dentro de N días (o ya vencido)
create or replace function pagos_proximos(clave text, dias int default 2)
returns int
language plpgsql security definer set search_path = public as $$
begin
  if clave is null or clave <> (select c.clave from config c where c.id = 1) then
    raise exception 'Clave incorrecta' using errcode = '28000';
  end if;
  return (select count(*) from deudas
          where proximo_pago is not null
            and proximo_pago <= (now() at time zone 'America/Bogota')::date + greatest(dias, 0));
end $$;
revoke all on function pagos_proximos(text, int) from public;
grant execute on function pagos_proximos(text, int) to anon, authenticated;

select 'Listo ✅ Deudas instaladas' as resultado;
