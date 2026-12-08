-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Instalación de la base de datos (Supabase)
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  Al terminar te muestra tu CLAVE SECRETA del buzón: guárdala, la necesitarás en MacroDroid.
--  Puedes ejecutarlo varias veces sin problema: no borra nada y la clave se mantiene.
-- ═════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- 1) Configuración privada: la clave del buzón y quién es la dueña.
--    Esta tabla NO se puede leer desde internet (no tiene permisos públicos).
create table if not exists config (
  id     int primary key default 1 check (id = 1),
  clave  text not null,
  duena  uuid
);
insert into config (id, clave)
values (1, encode(gen_random_bytes(18), 'hex'))   -- clave aleatoria, imposible de adivinar
on conflict (id) do nothing;

-- 2) Categorías
create table if not exists categorias (
  id      bigserial primary key,
  nombre  text not null,
  ambito  text not null check (ambito in ('personal', 'trabajo')),
  tipo    text not null check (tipo in ('gasto', 'ingreso')),
  icono   text,
  orden   int default 0,
  activa  boolean not null default true
);

-- 3) Movimientos
create table if not exists movimientos (
  id              uuid primary key default gen_random_uuid(),
  creado_en       timestamptz not null default now(),
  origen          text not null default 'sms' check (origen in ('sms', 'manual')),
  texto_original  text,
  huella          text unique,                       -- evita duplicados
  estado          text not null default 'nuevo'
                  check (estado in ('nuevo', 'por_clasificar', 'revisar', 'clasificado')),
  tipo            text check (tipo in ('gasto', 'ingreso')),
  subtipo         text,
  monto           numeric(14, 2),
  contraparte     text,
  fecha           timestamptz,
  ambito          text check (ambito in ('personal', 'trabajo')),
  categoria_id    bigint references categorias (id) on delete set null,
  nota            text,
  pregunta        boolean not null default false
);
create index if not exists movimientos_fecha_idx  on movimientos (fecha desc);
create index if not exists movimientos_estado_idx on movimientos (estado);

-- 4) Lo que la app aprende: comercio/persona → ámbito y categoría
create table if not exists reglas (
  clave         text primary key,
  ambito        text not null check (ambito in ('personal', 'trabajo')),
  categoria_id  bigint references categorias (id) on delete cascade,
  veces         int not null default 1,
  actualizado   timestamptz not null default now()
);

-- ─── Seguridad: solo la dueña ve y cambia sus datos ───
create or replace function es_duena() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and auth.uid() = (select duena from config where id = 1);
$$;

alter table config      enable row level security;  -- sin políticas = nadie la lee desde internet
alter table categorias  enable row level security;
alter table movimientos enable row level security;
alter table reglas      enable row level security;

drop policy if exists solo_duena on categorias;
drop policy if exists solo_duena on movimientos;
drop policy if exists solo_duena on reglas;
create policy solo_duena on categorias  for all to authenticated using (es_duena()) with check (es_duena());
create policy solo_duena on movimientos for all to authenticated using (es_duena()) with check (es_duena());
create policy solo_duena on reglas      for all to authenticated using (es_duena()) with check (es_duena());

-- La primera persona que inicia sesión queda como dueña (solo pasa una vez).
create or replace function reclamar_duena() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  update config set duena = auth.uid() where id = 1 and duena is null;
  return es_duena();
end $$;

-- ─── El BUZÓN: aquí MacroDroid envía cada SMS ───
create or replace function recibir_sms(clave text, texto text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  limpio text;
  nuevas int;
begin
  if clave is null or clave <> (select c.clave from config c where c.id = 1) then
    raise exception 'Clave incorrecta' using errcode = '28000';
  end if;
  limpio := btrim(regexp_replace(coalesce(texto, ''), '\s+', ' ', 'g'));
  if limpio = '' then return 'vacio'; end if;
  if limpio !~* 'bancolombia' then return 'ignorado'; end if;   -- ej: mensajes de Claro

  insert into movimientos (origen, texto_original, huella, estado)
  values ('sms', limpio, md5(lower(limpio)), 'nuevo')
  on conflict (huella) do nothing;
  get diagnostics nuevas = row_count;
  return case when nuevas = 1 then 'guardado' else 'duplicado' end;
end $$;

-- ─── Para el recordatorio diario de MacroDroid (movimientos sin clasificar hace más de N días) ───
drop function if exists pendientes_viejos(text);
create or replace function pendientes_viejos(clave text, dias int default 5)
returns int
language plpgsql security definer set search_path = public as $$
begin
  if clave is null or clave <> (select c.clave from config c where c.id = 1) then
    raise exception 'Clave incorrecta' using errcode = '28000';
  end if;
  return (select count(*) from movimientos
          where estado <> 'clasificado' and creado_en < now() - make_interval(days => greatest(dias, 0)));
end $$;

-- Permisos: quién puede llamar cada función
revoke all on function es_duena()                from public;
revoke all on function reclamar_duena()          from public;
revoke all on function recibir_sms(text, text)   from public;
revoke all on function pendientes_viejos(text, int) from public;
grant execute on function es_duena()               to authenticated;
grant execute on function reclamar_duena()         to authenticated;
grant execute on function recibir_sms(text, text)  to anon, authenticated;
grant execute on function pendientes_viejos(text, int) to anon, authenticated;

-- ─── Categorías iniciales ───
insert into categorias (nombre, ambito, tipo, icono, orden)
select * from (values
  ('Mercado',                  'personal', 'gasto',   '🛒', 1),
  ('Comida y restaurantes',    'personal', 'gasto',   '🍽️', 2),
  ('Transporte',               'personal', 'gasto',   '🚌', 3),
  ('Servicios del hogar',      'personal', 'gasto',   '💡', 4),
  ('Celular',                  'personal', 'gasto',   '📱', 5),
  ('Salud',                    'personal', 'gasto',   '💊', 6),
  ('Suscripciones',            'personal', 'gasto',   '🔁', 7),
  ('Entretenimiento y juegos', 'personal', 'gasto',   '🎮', 8),
  ('Transferencias a personas','personal', 'gasto',   '🤝', 9),
  ('Otros',                    'personal', 'gasto',   '•',  10),
  ('Equipo',                   'trabajo',  'gasto',   '📷', 1),
  ('Software y apps',          'trabajo',  'gasto',   '💻', 2),
  ('Transporte de trabajo',    'trabajo',  'gasto',   '🚕', 3),
  ('Publicidad',               'trabajo',  'gasto',   '📣', 4),
  ('Impuestos y trámites',     'trabajo',  'gasto',   '🧾', 5),
  ('Otros de trabajo',         'trabajo',  'gasto',   '•',  6),
  ('Pago de cliente',          'trabajo',  'ingreso', '💼', 1),
  ('Otros ingresos de trabajo','trabajo',  'ingreso', '✨', 2),
  ('Ingresos personales',      'personal', 'ingreso', '🎁', 1)
) as v(nombre, ambito, tipo, icono, orden)
where not exists (select 1 from categorias);

-- ─── Sugerencias iniciales (la app irá aprendiendo más sola) ───
insert into reglas (clave, ambito, categoria_id)
select r.clave, c.ambito, c.id
from (values
  ('TIENDAS ARA',          'Mercado'),
  ('DROGUERIA',            'Salud'),
  ('EMPOCALDAS',           'Servicios del hogar'),
  ('EFIGAS',               'Servicios del hogar'),
  ('CHEC',                 'Servicios del hogar'),
  ('RECARGA CELULAR',      'Celular'),
  ('GOOGLEONE',            'Suscripciones'),
  ('EPIC GAMES',           'Entretenimiento y juegos'),
  ('CAPCUT',               'Software y apps')
) as r(clave, categoria)
join categorias c on c.nombre = r.categoria
on conflict (clave) do nothing;

select 'Listo ✅ Base de datos instalada' as resultado,
       (select clave from config where id = 1) as tu_clave_secreta;
