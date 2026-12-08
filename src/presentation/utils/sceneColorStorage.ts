import AsyncStorage from '@react-native-async-storage/async-storage';

// Personalización de la escena 3D (Fase 2 del POC): color y/o textura
// elegidos, por mascota y por grupo (de color o de textura — son claves
// distintas: p.ej. cada pared tiene su propio grupo de color, pero las tres
// comparten un único grupo de textura "habitacion_paredes"). Guardado APARTE
// de Pet/IPetRepository a propósito: Pet se sincroniza con Supabase
// (SyncedPetRepository -> SyncQueue -> SupabasePetRepository) y ya hay un
// fallo conocido por una columna que falta en la tabla remota (colorNombre);
// esto queda solo en local hasta que exista una migración para subirlo.
const KEY = '@pet_tracker_colores_escena_3d';

export interface PersonalizacionGrupo {
  color?: string;
  texturaId?: string;
}

type MapaPorMascota = Record<string, Record<string, PersonalizacionGrupo>>;

async function leerTodo(): Promise<MapaPorMascota> {
  try {
    const json = await AsyncStorage.getItem(KEY);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    console.error('No se pudo leer la personalización de la escena 3D:', error);
    return {};
  }
}

async function escribirTodo(todo: MapaPorMascota): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(todo));
  } catch (error) {
    console.error('No se pudo guardar la personalización de la escena 3D:', error);
    throw new Error('No se pudo guardar.');
  }
}

function sinColor(entrada: PersonalizacionGrupo | undefined): PersonalizacionGrupo | undefined {
  return entrada?.texturaId != null ? { texturaId: entrada.texturaId } : undefined;
}

function sinTextura(entrada: PersonalizacionGrupo | undefined): PersonalizacionGrupo | undefined {
  return entrada?.color != null ? { color: entrada.color } : undefined;
}

export async function obtenerPersonalizacionMascota(petId: string): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  return todo[petId] ?? {};
}

/** Guarda (o sobrescribe) el color de un grupo, sin tocar su textura, y devuelve el mapa completo de esa mascota. */
export async function guardarColorMascota(
  petId: string,
  grupo: string,
  hex: string
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  grupos[grupo] = { ...grupos[grupo], color: hex };
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/** Quita el color guardado de un grupo (el glb ya trae su color por defecto); conserva su textura si tenía una. */
export async function borrarColorMascota(petId: string, grupo: string): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  const restante = sinColor(grupos[grupo]);
  if (restante == null) delete grupos[grupo];
  else grupos[grupo] = restante;
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/** Guarda (o sobrescribe) la textura de un grupo, sin tocar su color, y devuelve el mapa completo de esa mascota. */
export async function guardarTexturaMascota(
  petId: string,
  grupo: string,
  texturaId: string
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  grupos[grupo] = { ...grupos[grupo], texturaId };
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/** Quita la textura guardada de un grupo (el glb ya trae la textura por defecto); conserva su color si tenía uno. */
export async function borrarTexturaMascota(
  petId: string,
  grupo: string
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  const restante = sinTextura(grupos[grupo]);
  if (restante == null) delete grupos[grupo];
  else grupos[grupo] = restante;
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}
