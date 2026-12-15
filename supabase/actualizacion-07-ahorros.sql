-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 07: AHORROS (metas en tus bolsillos)
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- Las metas de ahorro se guardan junto a las deudas, con tipo 'ahorro'.
alter table deudas drop constraint if exists deudas_tipo_check;
alter table deudas add constraint deudas_tipo_check check (tipo in ('entidad', 'persona', 'servicio', 'me_deben', 'ahorro'));

select 'Listo ✅ Ahorros instalados' as resultado;
