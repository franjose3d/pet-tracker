-- La migración 0003 (walk_multi_pet) sustituyó `pet_id` por `pet_ids`
-- (array) y dejó dicho que el cliente ya no lo lee ni lo escribe, pero se
-- olvidó de quitarle la restricción NOT NULL original (0001_init): como
-- SupabaseWalkRepository.save() nunca escribe `pet_id`, TODO upsert de
-- `walks` fallaba con "null value in column pet_id violates not-null
-- constraint". No es un bug de la app (StartWalkUseCase ya impide iniciar
-- un paseo sin mascota) — es solo esta restricción obsoleta.
alter table public.walks
  alter column pet_id drop not null;

notify pgrst, 'reload schema';
