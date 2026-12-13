-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 06: deudas que se suman solas
--  (ej: la psicóloga cada semana, o alguien que te paga cada mes)
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- Cada cuánto se suma la cuota: 'semana', 'mes' o vacío (no se suma sola).
alter table deudas add column if not exists frecuencia text;
alter table deudas drop constraint if exists deudas_frecuencia_check;
alter table deudas add constraint deudas_frecuencia_check check (frecuencia is null or frecuencia in ('semana', 'mes'));

-- Las personas que te deben con cuota ya se sumaban cada mes: se deja escrito.
update deudas set frecuencia = 'mes' where tipo = 'me_deben' and cuota is not null and frecuencia is null;

select 'Listo ✅ Deudas que se suman solas' as resultado;
