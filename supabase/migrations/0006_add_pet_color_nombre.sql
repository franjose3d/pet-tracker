-- Añade el color del nombre pintado en el cuadro de la escena 3D (POC 3D,
-- ver sceneColorStorage/Scene3DPocScreen): la app ya lo envía en cada guardado
-- de mascota, pero la columna nunca se creó, así que todo upsert de `pets`
-- fallaba con "could not find the 'color_nombre' column" y, en cascada, los
-- paseos/deposiciones/pesos de esa mascota también fallaban (su FK a `pets`
-- nunca encontraba la fila, porque la mascota nunca llegó a subirse).
alter table public.pets
  add column if not exists color_nombre text;

comment on column public.pets.color_nombre is
  'Color (hex) del nombre pintado en el cuadro de la escena 3D. Por defecto #333333 en el cliente (ver Pet.ts).';

-- Refresca la caché de esquema de PostgREST al momento, en vez de esperar a
-- su recarga automática (hasta varios minutos).
notify pgrst, 'reload schema';
