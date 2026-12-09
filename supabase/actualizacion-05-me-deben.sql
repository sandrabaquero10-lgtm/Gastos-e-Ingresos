-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 05: LO QUE TE DEBEN + ingresos personales
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- Las personas que te deben se guardan junto a las deudas, con tipo 'me_deben'.
alter table deudas drop constraint if exists deudas_tipo_check;
alter table deudas add constraint deudas_tipo_check check (tipo in ('entidad', 'persona', 'servicio', 'me_deben'));

-- Dos categorías de ingresos personales:
-- 1) "Regalos y otros ingresos" (antes "Ingresos personales")
update categorias set nombre = 'Regalos y otros ingresos'
where nombre = 'Ingresos personales' and tipo = 'ingreso'
  and not exists (select 1 from categorias where nombre = 'Regalos y otros ingresos');
insert into categorias (nombre, ambito, tipo, icono, orden)
select 'Regalos y otros ingresos', 'personal', 'ingreso', '🎁', 1
where not exists (select 1 from categorias where nombre = 'Regalos y otros ingresos');

-- 2) "Me pagaron lo que me deben" (especial: va unida a la persona que te debe)
insert into categorias (nombre, ambito, tipo, icono, orden, especial)
select 'Me pagaron lo que me deben', 'personal', 'ingreso', '🤝', 2, 'cobros'
where not exists (select 1 from categorias where especial = 'cobros');

select 'Listo ✅ "Te deben" instalado' as resultado;
