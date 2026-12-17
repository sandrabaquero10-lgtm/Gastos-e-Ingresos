-- ═════════════════════════════════════════════════════════════
--  MIS CUENTAS · Actualización 08: FOTOS DE FACTURAS
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  No borra nada. Se puede ejecutar varias veces sin problema.
-- ═════════════════════════════════════════════════════════════

-- Cada movimiento puede tener la foto de su factura (aquí se guarda dónde está la foto).
alter table movimientos add column if not exists adjunto text;

-- Carpeta PRIVADA para las fotos (solo tú puedes verlas).
insert into storage.buckets (id, name, public)
values ('facturas', 'facturas', false)
on conflict (id) do nothing;

drop policy if exists facturas_duena on storage.objects;
create policy facturas_duena on storage.objects for all to authenticated
  using (bucket_id = 'facturas' and public.es_duena())
  with check (bucket_id = 'facturas' and public.es_duena());

select 'Listo ✅ Facturas instaladas' as resultado;
