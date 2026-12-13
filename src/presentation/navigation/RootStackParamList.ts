import { PetEventType } from '../../domain/entities/PetEvent';

// PetEvent vive en el stack raíz (por encima de las pestañas) para poder
// abrirse desde cualquier pestaña (Perfil, POC 3D...) y volver siempre a la
// pestaña de la que se salió, en vez de forzar el cambio a "Profile". Tienda
// vive aquí por el mismo motivo (se abre desde POC 3D) y porque así, al
// apilarse por encima de "Tabs", la pestaña POC 3D (con la escena 3D) sigue
// montada debajo sin desmontarse (ver Scene3DPocScreen/TiendaScreen).
export type RootStackParamList = {
  Tabs: undefined;
  PetEvent: { type: PetEventType };
  // categoriaInicial/slotDestino: los manda Scene3DPocScreen al pulsar
  // "Cambiar" en la hoja de un juguete (ver juguetes de 3 slots), para abrir
  // la Tienda directamente en Juguetes con ese slot ya preseleccionado.
  Tienda: { categoriaInicial?: string; slotDestino?: 1 | 2 | 3 } | undefined;
  // Se abre al tocar la cartilla del veterinario en el POC 3D (accion
  // "historial"); replica las secciones de salud de ProfileScreen para la
  // mascota activa (ver CartillaScreen).
  Cartilla: undefined;
};
