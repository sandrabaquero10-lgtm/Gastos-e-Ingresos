-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 04: SERVICIOS (luz, agua, gas…)
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- Los servicios se guardan junto a las deudas, con tipo 'servicio'.
alter table deudas drop constraint if exists deudas_tipo_check;
alter table deudas add constraint deudas_tipo_check check (tipo in ('entidad', 'persona', 'servicio'));

-- ¿La fecha del próximo pago la calculó la app (true) o la escribiste tú (false)?
alter table deudas add column if not exists estimado boolean not null default false;

select 'Listo ✅ Servicios instalados' as resultado;
