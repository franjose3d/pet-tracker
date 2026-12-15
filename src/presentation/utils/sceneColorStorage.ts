import AsyncStorage from '@react-native-async-storage/async-storage';
import { fondoIdValido, FONDO_DEFECTO } from './catalogoTienda';

// Personalización de la escena 3D (Fase 2 del POC): color y/o textura
// elegidos, por mascota y por grupo (de color o de textura — son claves
// distintas: p.ej. cada pared tiene su propio grupo de color, pero las tres
// comparten un único grupo de textura "habitacion_paredes"). Guardado APARTE
// de Pet/IPetRepository a propósito: Pet se sincroniza con Supabase
// (SyncedPetRepository -> SyncQueue -> SupabasePetRepository) y ya hay un
// fallo conocido por una columna que falta en la tabla remota (colorNombre);
// esto queda solo en local hasta que exista una migración para subirlo.
const KEY = '@pet_tracker_colores_escena_3d';
// Clave aparte (no dentro de KEY) para el estado de la Tienda: así no hace
// falta migrar la forma de los datos ya guardados en KEY (Record<petId,
// Record<grupo, PersonalizacionGrupo>>) al añadir puntos/comprados.
const KEY_TIENDA = '@pet_tracker_tienda_escena_3d';
const PUNTOS_INICIALES = 500;
// Clave aparte también para el fondo elegido: es un valor único por mascota,
// no "por grupo" como PersonalizacionGrupo (ni Cama ni Mueble ni ningún nodo
// lo gobierna), así que no tiene sitio natural en el mapa `grupos` de KEY.
const KEY_FONDO = '@pet_tracker_fondo_escena_3d';

export interface PersonalizacionGrupo {
  color?: string;
  texturaId?: string;
  // Pieza de catálogo elegida para un slot "cambiar" (p.ej. "cama" ->
  // id_pieza de catalogo-piezas.json). Clave de grupo distinta a la de color/
  // textura (p.ej. "cama" en minúscula, igual que el campo "cambiable" de la
  // escena), así que nunca pisa las entradas de color de "Cama".
  piezaId?: string;
  // Ángulo de giro (grados, múltiplos de 45, alrededor del eje Y) del
  // juguete colocado en un slot "juguete_1/2/3" (ver guardarRotacionJuguete);
  // sin entrada (dato antiguo, anterior a esta función) equivale a 0. Solo
  // tiene sentido junto a piezaId; se reinicia a 0 al cambiar de pieza (ver
  // guardarPiezaMascota) y se borra junto con ella (ver borrarPiezaMascota).
  rotY?: number;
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

// Quita una sola clave de la entrada de un grupo y conserva las demás (p.ej.
// borrar el color de un grupo no debe tocar su textura o pieza, y viceversa);
// devuelve undefined si no queda ninguna clave, para borrar el grupo entero.
function sinClave<K extends keyof PersonalizacionGrupo>(
  entrada: PersonalizacionGrupo | undefined,
  clave: K
): PersonalizacionGrupo | undefined {
  if (entrada == null) return undefined;
  const { [clave]: _omitida, ...resto } = entrada;
  return Object.keys(resto).length > 0 ? resto : undefined;
}

// Migración única: antes de los 3 slots de juguete (ver SlotJuguete en
// catalogoTienda), el juguete equipado vivía en un único grupo "juguete". Si
// se encuentra esa forma antigua y el slot 1 todavía está libre, se traslada
// ahí (se guarda ya migrado) en vez de perderlo; si el slot 1 ya tiene algo
// (no debería poder pasar, pero por si acaso), se descarta la entrada vieja
// en vez de pisar lo que ya hay.
async function migrarJugueteUnicoASlots(
  petId: string,
  todo: MapaPorMascota,
  grupos: Record<string, PersonalizacionGrupo>
): Promise<Record<string, PersonalizacionGrupo>> {
  const antiguo = grupos['juguete'];
  if (antiguo?.piezaId == null) return grupos;
  const { juguete: _antiguo, ...resto } = grupos;
  const nuevo = grupos['juguete_1']?.piezaId == null ? { ...resto, juguete_1: antiguo } : resto;
  todo[petId] = nuevo;
  await escribirTodo(todo);
  return nuevo;
}

export async function obtenerPersonalizacionMascota(petId: string): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = todo[petId] ?? {};
  if (grupos['juguete'] == null) return grupos;
  return migrarJugueteUnicoASlots(petId, todo, grupos);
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
  const restante = sinClave(grupos[grupo], 'color');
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
  const restante = sinClave(grupos[grupo], 'texturaId');
  if (restante == null) delete grupos[grupo];
  else grupos[grupo] = restante;
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/**
 * Guarda (o sobrescribe) la pieza elegida de un slot "cambiar" (p.ej. "cama"),
 * y devuelve el mapa completo de esa mascota. Reinicia rotY a 0: un ángulo
 * dejado por la pieza anterior de ese slot no debe "heredarse" (solo importa
 * para los slots de juguete, pero no está de más en los demás).
 */
export async function guardarPiezaMascota(
  petId: string,
  grupo: string,
  piezaId: string
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  grupos[grupo] = { ...grupos[grupo], piezaId, rotY: 0 };
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/** Quita la pieza elegida de un slot "cambiar" (vuelve a la pieza original de la escena), junto con su ángulo de giro si tenía uno. */
export async function borrarPiezaMascota(
  petId: string,
  grupo: string
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  const restante = sinClave(sinClave(grupos[grupo], 'piezaId'), 'rotY');
  if (restante == null) delete grupos[grupo];
  else grupos[grupo] = restante;
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

/**
 * Guarda (o sobrescribe) el ángulo de giro (grados, múltiplos de 45,
 * alrededor del eje Y) de un juguete YA colocado en un slot; no toca su
 * piezaId. Pensado para guardarse en cada pulsación de ⟲/⟳ (ver "Girar" en
 * la hoja del juguete), no solo al cerrarla.
 */
export async function guardarRotacionJuguete(
  petId: string,
  grupo: string,
  rotY: number
): Promise<Record<string, PersonalizacionGrupo>> {
  const todo = await leerTodo();
  const grupos = { ...(todo[petId] ?? {}) };
  grupos[grupo] = { ...grupos[grupo], rotY };
  todo[petId] = grupos;
  await escribirTodo(todo);
  return grupos;
}

// --- Tienda: puntos simulados y compras (sin pagos reales ni backend) ---
export interface EstadoTienda {
  puntos: number;
  comprados: string[];
}

type MapaTiendaPorMascota = Record<string, EstadoTienda>;

async function leerTodoTienda(): Promise<MapaTiendaPorMascota> {
  try {
    const json = await AsyncStorage.getItem(KEY_TIENDA);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    console.error('No se pudo leer el estado de la tienda:', error);
    return {};
  }
}

async function escribirTodoTienda(todo: MapaTiendaPorMascota): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_TIENDA, JSON.stringify(todo));
  } catch (error) {
    console.error('No se pudo guardar el estado de la tienda:', error);
    throw new Error('No se pudo guardar.');
  }
}

export async function obtenerEstadoTienda(petId: string): Promise<EstadoTienda> {
  const todo = await leerTodoTienda();
  return todo[petId] ?? { puntos: PUNTOS_INICIALES, comprados: [] };
}

/** Vuelve a los puntos iniciales y vacía lo comprado de esa mascota (no toca lo ya equipado). */
export async function reiniciarEstadoTienda(petId: string): Promise<EstadoTienda> {
  const todo = await leerTodoTienda();
  const nuevo: EstadoTienda = { puntos: PUNTOS_INICIALES, comprados: [] };
  todo[petId] = nuevo;
  await escribirTodoTienda(todo);
  return nuevo;
}

/**
 * Compra un artículo (precio en puntos) si no lo tenía ya. Si ya estaba
 * comprado, no cobra de nuevo. Lanza si no hay puntos suficientes.
 */
export async function comprarItemTienda(petId: string, itemId: string, precioPuntos: number): Promise<EstadoTienda> {
  const todo = await leerTodoTienda();
  const estado = todo[petId] ?? { puntos: PUNTOS_INICIALES, comprados: [] };
  if (estado.comprados.includes(itemId)) return estado;
  if (estado.puntos < precioPuntos) throw new Error('No tienes suficientes puntos.');
  const nuevo: EstadoTienda = { puntos: estado.puntos - precioPuntos, comprados: [...estado.comprados, itemId] };
  todo[petId] = nuevo;
  await escribirTodoTienda(todo);
  return nuevo;
}

// --- Fondo de la escena (categoría "fondos" de la Tienda) ---
type MapaFondoPorMascota = Record<string, string>;

async function leerTodoFondo(): Promise<MapaFondoPorMascota> {
  try {
    const json = await AsyncStorage.getItem(KEY_FONDO);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    console.error('No se pudo leer el fondo de la escena 3D:', error);
    return {};
  }
}

async function escribirTodoFondo(todo: MapaFondoPorMascota): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_FONDO, JSON.stringify(todo));
  } catch (error) {
    console.error('No se pudo guardar el fondo de la escena 3D:', error);
    throw new Error('No se pudo guardar.');
  }
}

export async function obtenerFondoMascota(petId: string): Promise<string> {
  const todo = await leerTodoFondo();
  const guardado = todo[petId];
  // Un fondo guardado puede haber sido retirado del catálogo (ver
  // fondoIdValido): cae a FONDO_DEFECTO en vez de intentar pintar uno que ya
  // no existe.
  return guardado != null ? fondoIdValido(guardado) : FONDO_DEFECTO;
}

/** Guarda (o sobrescribe) el fondo elegido para esa mascota. */
export async function guardarFondoMascota(petId: string, fondoId: string): Promise<string> {
  const todo = await leerTodoFondo();
  todo[petId] = fondoId;
  await escribirTodoFondo(todo);
  return fondoId;
}
