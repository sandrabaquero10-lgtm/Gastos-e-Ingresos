-- ═════════════════════════════════════════════════════════════
--  ACTUALIZACIÓN 2 · Recordatorio a los 5 días
--  Pega este archivo en Supabase → SQL Editor → Ejecutar. Solo una vez.
-- ═════════════════════════════════════════════════════════════
drop function if exists pendientes_viejos(text);

-- Cuenta los movimientos sin clasificar que llevan más de "dias" días (5 por defecto).
-- MacroDroid lo consulta una vez al día; de paso mantiene despierta la base de datos.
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

revoke all on function pendientes_viejos(text, int) from public;
grant execute on function pendientes_viejos(text, int) to anon, authenticated;

select 'Listo ✅ Recordatorio actualizado a 5 días' as resultado;
