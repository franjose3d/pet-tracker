import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { RouteProp, useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSharedValue } from 'react-native-worklets-core';
import { File } from 'expo-file-system';
import {
  DefaultLight,
  Entity,
  Light,
  FilamentScene,
  FilamentView,
  ModelRenderer,
  RenderCallbackContext,
  useBuffer,
  useFilamentContext,
  useModel,
  useWorkletEffect,
} from 'react-native-filament';
import { DroppingFormModal, DroppingFormValues } from '../components/DroppingFormModal';
import { WeightFormModal, WeightFormValues } from '../components/WeightFormModal';
import { PetNameFormModal, PetNameFormValues } from '../components/PetNameFormModal';
import { useDependencies } from '../context/DependencyContext';
import { useActivePet } from '../context/ActivePetContext';
import { pintarPanelNombre } from '../utils/petNamePanelTexture';
import { TabParamList } from '../navigation/TabParamList';
import {
  archivoPorFondoId,
  archivoPorTexturaId,
  ARCHIVO_PIEZA,
  catalogoColores,
  catalogoTexturas,
  FONDO_DEFECTO,
  GRUPO_COLOR_POR_TIPO,
  miniaturaDe,
  NODOS_ESCENA_POR_TIPO,
  PIEZA_POR_ID,
  SLOTS_JUGUETE,
  SlotJuguete,
  TEXTURA_POR_ID,
  DEFECTO_LINEAL_POR_PIEZA,
  idColor,
  idTextura,
  PruebaTienda,
} from '../utils/catalogoTienda';
import {
  borrarColorMascota,
  borrarPiezaMascota,
  borrarTexturaMascota,
  comprarItemTienda,
  guardarColorMascota,
  guardarFondoMascota,
  guardarPiezaMascota,
  guardarRotacionJuguete,
  guardarTexturaMascota,
  obtenerEstadoTienda,
  obtenerFondoMascota,
  obtenerPersonalizacionMascota,
  PersonalizacionGrupo,
} from '../utils/sceneColorStorage';

// Escena "manga" exportada desde Blender (ver escena-perro.json para nodos,
// acciones y medidas, y escena-perro-manga.json/.glb para los materiales
// unlit con texturas horneadas que usa la escena). Metro necesita un
// require() estático para resolver y empaquetar el asset.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sceneAsset = require('../../../assets/3d/escena-perro-manga.glb');
// Báscula: pieza FIJA de la escena (no va en la Tienda, no tiene slot, no se
// recarga al cambiar de mascota), exportada como .glb propio en vez de ir
// dentro de escena-perro-manga.glb. Su nodo "bascula" (y el hijo invisible
// "Hit_Bascula") están registrados a mano en escena-perro.json junto al resto
// de objetos (Correa/Cartilla/...) para que ACCION_POR_NODO/NODOS_COLOREABLES
// los traten igual, aunque su malla cargue de este archivo aparte.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const basculaAsset = require('../../../assets/3d/bascula.glb');
// Percha: igual que la báscula, pieza fija (no va en la Tienda, no se
// recarga al cambiar de mascota). Trae dos empties hijos, Slot_Correa_1/2
// (ver personalizacion.correas en escena-perro.json): puntos de enganche de
// correas. De momento solo existe una correa (siempre en Slot_Correa_1, ya
// colocada en escena-perro-manga.glb, sin tocar), así que aquí NO se activa
// ningún desplazamiento todavía — se deja preparado para cuando haya más de
// una correa, con el mismo patrón que Slot_Juguete_N.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const perchaAsset = require('../../../assets/3d/percha.glb');
const sceneSpec = require('../../../assets/3d/escena-perro.json') as {
  objetos: {
    nodo: string;
    accion: string | null;
    zona_toque: boolean;
    editable?: 'color' | 'color_marco';
    grupo_color?: string;
  }[];
  personalizacion: {
    colores: {
      paleta_sugerida: string[];
      // v9: nodos "tenibles" (textura base neutra; el color elegido es el
      // color real), "multiplicativos" (textura con color propio; el color
      // elegido actúa como filtro) y "planos" (color sólido, sin textura).
      nodos_tenibles: Record<string, string[]>; // nodo -> nombres de material
      materiales_tenibles: Record<
        string,
        { color_defecto_lineal: [number, number, number, number]; color_aspecto_original_hex: string }
      >;
      nodos_multiplicativos: string[];
      nodos_planos: Record<string, string[]>;
    };
    // 3 slots vacíos (empties, sin malla) donde se colocan los juguetes del
    // catálogo (ver PiezaJugueteActiva); radio_max_m es el radio horizontal
    // que cada uno admite antes de que el juguete se salga de su hueco.
    juguetes: {
      slots: string[];
      radio_max_m: number;
    };
  };
};

// nombre de nodo -> acción ("Cama" -> "perfil", ...). Los Hit_* también apuntan a su acción.
const ACCION_POR_NODO: Record<string, string> = Object.fromEntries(
  sceneSpec.objetos.filter((o) => o.accion).map((o) => [o.nodo, o.accion as string])
);
const NODOS_HIT = sceneSpec.objetos.filter((o) => o.zona_toque).map((o) => o.nodo);

// --- Juguetes (3 slots: ver sceneColorStorage/catalogoTienda.grupoJuguete) ---
// Nombres de los 3 nodos-empty de la escena (Slot_Juguete_1/2/3); sus
// posiciones reales se leen del motor en runtime (ver desplazamientoSlot en
// PiezaJugueteActiva), nunca de este JSON: su "posicion_m" usa un orden de
// ejes distinto al de glTF y sería fácil desincronizarse.
const NOMBRES_SLOT_JUGUETE = sceneSpec.personalizacion.juguetes.slots;
const RADIO_MAX_JUGUETE_M = sceneSpec.personalizacion.juguetes.radio_max_m;
// Cada juguete del catálogo puede medir hasta ~0.5m (ver medidas_m), mucho
// más que el diámetro del slot (2 * radio_max_m): se encoge automáticamente
// para que quepa, a menos que el catálogo ya traiga un "escala" explícito
// (ajuste manual tras comprobarlo en pantalla, ver catalogoTienda.ts).
// Reconoce un grupo "juguete_1/2/3" (ver catalogoTienda.grupoJuguete) entre
// las claves de piezasMascota, que para el resto de tipos son su propio
// nombre de tipo ("cama", "mueble"...) sin sufijo de slot.
const COINCIDE_GRUPO_JUGUETE = /^juguete_([123])$/;

function escalaJuguete(pieza: (typeof PIEZA_POR_ID)[string]): number {
  if (pieza.escala != null) return pieza.escala;
  const medidas = pieza.medidas_m;
  if (medidas == null) return 1;
  const huellaHorizontal = Math.max(medidas[0], medidas[2]);
  if (huellaHorizontal <= 0) return 1;
  return Math.min(1, (RADIO_MAX_JUGUETE_M * 2) / huellaHorizontal);
}

// --- Modo "Colores" ---
// Nodo con editable=="color"/"color_marco" -> grupo de color que lo gobierna.
// Mueble y Mueble_Lateral comparten grupo ("Mueble", vía grupo_color): un
// solo color se aplica a los dos. Cuadro usa "color_marco": solo afecta al
// material Cuadro_marco, nunca a Cuadro_panel (ese lleva la textura del nombre).
type NodoColoreable = { nodo: string; grupo: string; soloMaterial?: string };
const NODOS_COLOREABLES: NodoColoreable[] = sceneSpec.objetos
  .filter((o) => o.editable === 'color' || o.editable === 'color_marco')
  .map((o) => ({
    nodo: o.nodo,
    grupo: o.grupo_color ?? o.nodo,
    soloMaterial: o.editable === 'color_marco' ? 'Cuadro_marco' : undefined,
  }));
const GRUPO_COLOR_POR_NODO: Record<string, string> = Object.fromEntries(
  NODOS_COLOREABLES.map((n) => [n.nodo, n.grupo])
);
const NODOS_POR_GRUPO_COLOR: Record<string, NodoColoreable[]> = {};
for (const n of NODOS_COLOREABLES) {
  (NODOS_POR_GRUPO_COLOR[n.grupo] ??= []).push(n);
}

// grupo -> 'tenible' | 'multiplicativo' | 'plano' (ver personalizacion.colores
// del JSON). Solo se usa para el aviso "tiñe su color original"; Restablecer
// es igual para los tres tipos (ver DEFECTO_LINEAL_POR_MATERIAL).
const TIPO_POR_GRUPO: Record<string, 'tenible' | 'multiplicativo' | 'plano'> = {};
for (const nodo in sceneSpec.personalizacion.colores.nodos_tenibles) {
  TIPO_POR_GRUPO[GRUPO_COLOR_POR_NODO[nodo] ?? nodo] = 'tenible';
}
for (const nodo of sceneSpec.personalizacion.colores.nodos_multiplicativos) {
  TIPO_POR_GRUPO[GRUPO_COLOR_POR_NODO[nodo] ?? nodo] = 'multiplicativo';
}
for (const nodo in sceneSpec.personalizacion.colores.nodos_planos) {
  TIPO_POR_GRUPO[GRUPO_COLOR_POR_NODO[nodo] ?? nodo] = 'plano';
}

// nombre de material -> su color por defecto en el .glb (espacio LINEAL).
// Los "tenibles" vienen del JSON (materiales_tenibles.color_defecto_lineal);
// Cuadro_marco no tiene ese campo en el JSON (solo lo traen los tenibles), así
// que su valor se deja aquí tal cual se exportó; si se vuelve a exportar el
// .glb con otro marco por defecto, hay que actualizar este número a mano.
// DEFECTO_LINEAL_POR_PIEZA añade "<id>_mat" -> color_defecto de cada pieza de
// catálogo con glb propio (ver catalogoTienda), para que Restablecer en
// Colores vuelva al color de la pieza activa, no al de la escena base.
const MATERIALES_TENIBLES = sceneSpec.personalizacion.colores.materiales_tenibles;
const DEFECTO_LINEAL_POR_MATERIAL: Record<string, [number, number, number, number]> = {
  ...Object.fromEntries(Object.entries(MATERIALES_TENIBLES).map(([mat, info]) => [mat, info.color_defecto_lineal])),
  Cuadro_marco: [0.36, 0.24, 0.14, 1],
  ...DEFECTO_LINEAL_POR_PIEZA,
};
// Blanco [1,1,1,1]: valor por defecto de glTF para un material sin
// baseColorFactor propio (los "multiplicativos" de esta escena).
const DEFECTO_LINEAL_BLANCO: [number, number, number, number] = [1, 1, 1, 1];
// Contorno negro horneado de las piezas de catálogo (ver assets de camas):
// cada glb trae "<id>_mat" (cuerpo, tenible) y este material fijo para el
// trazo de contorno. ColoresPersonalizados nunca debe tocarlo (ni al teñir
// ni al Restablecer ni al forzar blanco), o el contorno desaparecería.
const MATERIAL_SIN_TINTE = 'Tinta_manga';

function linealASRGB(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
function linealAHex([r, g, b]: [number, number, number, number]): string {
  const canal = (v: number) =>
    Math.round(Math.min(1, Math.max(0, linealASRGB(v))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${canal(r)}${canal(g)}${canal(b)}`.toUpperCase();
}
// Un grupo puede tener más de un material con aspecto distinto (Mueble_mat/
// Mueble_mat2): se usa el primero solo para la vista previa del panel, no
// para aplicar el color (eso sí respeta cada material por separado). Se
// calcula a partir de DEFECTO_LINEAL_POR_MATERIAL (la misma fuente que usa
// Restablecer) para que la vista previa nunca pueda discrepar de lo que
// Restablecer deja en pantalla.
const PRIMER_MATERIAL_POR_GRUPO: Record<string, string> = {};
for (const nodos of [sceneSpec.personalizacion.colores.nodos_tenibles, sceneSpec.personalizacion.colores.nodos_planos]) {
  for (const nodo in nodos) {
    const grupo = GRUPO_COLOR_POR_NODO[nodo] ?? nodo;
    if (PRIMER_MATERIAL_POR_GRUPO[grupo] != null) continue;
    const primerMaterial = nodos[nodo][0];
    if (primerMaterial != null) PRIMER_MATERIAL_POR_GRUPO[grupo] = primerMaterial;
  }
}
const ASPECTO_ORIGINAL_POR_GRUPO: Record<string, string> = Object.fromEntries(
  Object.entries(PRIMER_MATERIAL_POR_GRUPO).map(([grupo, mat]) => [
    grupo,
    linealAHex(DEFECTO_LINEAL_POR_MATERIAL[mat] ?? DEFECTO_LINEAL_BLANCO),
  ])
);
// Valor especial (nunca persistido) para "Restablecer": solo vive en el
// estado de React de esta sesión, para que el worklet repinte ya cada
// material a su color por defecto; no hace falta guardarlo porque el glb ya
// trae ese color de fábrica (ver sceneColorStorage).
const RESTABLECER = '__restablecer__';

// --- Escena "manga" (ver escena-perro-manga.json): mismo color por defecto
// en todos los grupos, EXCEPTO Cama/Mueble/Alfombra/Plato: el color ya está
// horneado en la textura, así que su material no debe aportar ningún tinte
// de fábrica (blanco = textura tal cual). Derivado de
// NODOS_POR_GRUPO_COLOR/nodos_tenibles (no se escriben los nombres de
// material a mano) para no desincronizarse si cambia el glb.
const GRUPOS_BLANCOS_EN_MANGA = ['Cama', 'Mueble', 'Alfombra', 'Plato'];
const MATERIALES_BLANCOS_EN_MANGA = new Set(
  GRUPOS_BLANCOS_EN_MANGA.flatMap(
    (grupo) =>
      NODOS_POR_GRUPO_COLOR[grupo]?.flatMap((n) => sceneSpec.personalizacion.colores.nodos_tenibles[n.nodo] ?? []) ??
      []
  )
);
const DEFECTO_LINEAL_POR_MATERIAL_EFECTIVO: Record<string, [number, number, number, number]> = (() => {
  const resultado = { ...DEFECTO_LINEAL_POR_MATERIAL };
  for (const mat of MATERIALES_BLANCOS_EN_MANGA) resultado[mat] = DEFECTO_LINEAL_BLANCO;
  return resultado;
})();
const ASPECTO_ORIGINAL_POR_GRUPO_EFECTIVO: Record<string, string> = (() => {
  const resultado = { ...ASPECTO_ORIGINAL_POR_GRUPO };
  for (const grupo of GRUPOS_BLANCOS_EN_MANGA) resultado[grupo] = '#FFFFFF';
  return resultado;
})();

// El resto de grupos (Arenero/Botiquin/Correa/Cartilla/Cuadro/
// Habitacion_Suelo/Pared_*) van en blanco por DEFECTO (nodo de escena sin
// pieza de catálogo activa, o pieza activa no teñible): el color horneado en
// su textura se ve tal cual, igual que antes de que existiera ningún catálogo
// para ellos.
// A diferencia de Botiquin/Cartilla/Cuadro/Habitacion_Suelo/Pared_* (sin
// ninguna pieza de catálogo propia teñible todavía), Arenero y Correa SÍ
// tienen piezas de catálogo mezclando teñibles y no teñibles (ver
// catalogo-piezas.json): forzar blanco a todo el grupo sin más rompería el
// tinte real de un arenero teñible equipado. Por eso, a diferencia de la
// báscula/percha (siempre teñibles, sin nodo de escena "de serie" con el que
// competir), aquí el forzado a blanco se recalcula cada vez según la pieza
// ACTIVA de ese tipo (ver gruposForzadosBlanco en Scene3DPocContent):
// ninguna pieza activa, o una no teñible (p.ej. arenero_piedra), fuerza
// blanco iqual que siempre; una pieza teñible activa (p.ej.
// arenero_cubierto) se excluye de la lista y se tiñe de verdad.
const GRUPOS_MULTIPLICATIVOS_TENIBLES_EN_MANGA = ['bascula', 'percha'];
const GRUPOS_FORZADOS_BLANCO_EN_MANGA = Object.keys(NODOS_POR_GRUPO_COLOR).filter(
  (grupo) => !GRUPOS_BLANCOS_EN_MANGA.includes(grupo) && !GRUPOS_MULTIPLICATIVOS_TENIBLES_EN_MANGA.includes(grupo)
);
// grupo de color -> tipo de catálogo (inverso de GRUPO_COLOR_POR_TIPO): para
// saber, dado un grupo forzado a blanco por defecto (p.ej. "Arenero"), qué
// entrada de piezasMascota mirar para decidir si la pieza ACTIVA de ese tipo
// es teñible. 1:1 (cada tipo tiene un único grupo de color), de ahí el
// Object.fromEntries directo sin agrupar.
const TIPO_POR_GRUPO_COLOR: Record<string, string> = Object.fromEntries(
  Object.entries(GRUPO_COLOR_POR_TIPO).map(([tipo, grupo]) => [grupo, tipo])
);

// Este grupo de TEXTURA (no de color) se ignora si no se ha elegido
// explícitamente en esta sesión: el glb ya trae su propia textura horneada
// por defecto, y una elegida en una sesión anterior no debe reaplicarse sola.
const GRUPOS_TEXTURA_SOLO_SESION = ['habitacion_paredes'];

// --- Modo "Texturas" ---
// Catálogo de texturas (ver assets/3d/texturas/catalogo.json, y catalogoTienda
// para los requires estáticos): el color (baseColorFactor) tiñe la textura,
// así que cambiar una no toca la otra. Simplificación (ver Tienda): en este
// modo solo se ofrecen "liso", la textura por defecto del grupo y las que ya
// se hayan comprado; el resto solo se ve en la Tienda.
// material "tenible" -> nodo que lo trae (nodos_tenibles ya da nodo->materiales;
// aquí se invierte). Sirve para ir de un material del catálogo de texturas a
// su entity, igual que GRUPO_COLOR_POR_NODO hace para colores.
const NODO_POR_MATERIAL: Record<string, string> = {};
for (const nodo in sceneSpec.personalizacion.colores.nodos_tenibles) {
  for (const mat of sceneSpec.personalizacion.colores.nodos_tenibles[nodo]) {
    NODO_POR_MATERIAL[mat] = nodo;
  }
}
// nodo -> grupo de textura (p.ej. Pared_Fondo/Pared_Izq/Pared_Der ->
// "habitacion_paredes", las tres comparten una sola textura aunque cada una
// tenga su propio color independiente).
const GRUPO_TEXTURA_POR_NODO: Record<string, string> = {};
for (const grupo in catalogoTexturas.grupos) {
  for (const material of catalogoTexturas.grupos[grupo].materiales) {
    const nodo = NODO_POR_MATERIAL[material];
    if (nodo != null) GRUPO_TEXTURA_POR_NODO[nodo] = grupo;
  }
}

// grupo de color -> hex a usar cuando NO hay colorElegido, solo para los
// grupos cuya textura activa es "color_propio" (color_defecto explícito,
// p.ej. blanco [1,1,1,1] = se ve la textura tal cual). El caso "tenible"
// (color_defecto:"material") no necesita entrada aquí: ya lo resuelve
// DEFECTO_LINEAL_POR_MATERIAL dentro de ColoresPersonalizados, igual que
// antes de haber texturas "color_propio". linealAHex reutiliza la misma
// conversión que ASPECTO_ORIGINAL_POR_GRUPO para que la vista previa del
// panel nunca pueda discrepar de lo que se pinta en la escena.
function defectoHexPorTexturaActiva(texturasMascota: Record<string, string>): Record<string, string> {
  const resultado: Record<string, string> = {};
  for (const nodo in GRUPO_TEXTURA_POR_NODO) {
    const grupoTextura = GRUPO_TEXTURA_POR_NODO[nodo];
    const texturaId = texturasMascota[grupoTextura] ?? catalogoTexturas.grupos[grupoTextura]?.textura_defecto;
    const textura = texturaId != null ? TEXTURA_POR_ID[texturaId] : undefined;
    if (textura == null || textura.color_defecto === 'material') continue;
    const grupoColor = GRUPO_COLOR_POR_NODO[nodo] ?? nodo;
    resultado[grupoColor] = linealAHex(textura.color_defecto);
  }
  return resultado;
}

// Un artículo (color/textura/pieza) es usable sin comprar si es gratis
// (precio 0); si no, hace falta que su id (con namespace, ver idColor/
// idTextura/idPieza) esté en "comprados".
function estaDesbloqueado(precioPuntos: number, idConNamespace: string, comprados: string[]): boolean {
  return precioPuntos <= 0 || comprados.includes(idConNamespace);
}

// --- Piezas de catálogo (camas, muebles, juguetes...) intercambiables por tipo ---
// Cada glb con pieza propia (ver ARCHIVO_PIEZA en catalogoTienda) trae un
// único nodo, ya colocado en el anclaje de su slot en la escena, cuyo nombre
// es igual a su id_pieza y lleva extras (accion/editable/cambiable) iguales
// a los del esquema catalogoPiezas.extras_nodo. Se registran aquí para que una
// pieza se comporte EXACTAMENTE como el nodo original de ESE TIPO en la
// escena, en toque (misma acción, buscada en el propio nodo original del
// tipo vía NODOS_ESCENA_POR_TIPO, NUNCA una acción fija para todos los
// tipos: Mueble/Alfombra no tienen, Arenero/Comedero/Correa/Cuadro tienen la
// suya propia) y en Colores (su propio grupo, solo si el tipo es colorable:
// ver GRUPO_COLOR_POR_TIPO, que a propósito no tiene entrada para "juguete"
// -tenible:false en su catálogo, no se tiñe ni aparece en Colores-), sin
// ningún camino de código nuevo en manejarToqueEntidad.
for (const piezaId of Object.keys(ARCHIVO_PIEZA)) {
  const pieza = PIEZA_POR_ID[piezaId];
  if (pieza == null) continue;
  const nodoOriginalDelTipo = NODOS_ESCENA_POR_TIPO[pieza.tipo]?.[0];
  const accionDelTipo = nodoOriginalDelTipo != null ? ACCION_POR_NODO[nodoOriginalDelTipo] : undefined;
  if (accionDelTipo != null) ACCION_POR_NODO[piezaId] = accionDelTipo;
  const grupoColorDelTipo = GRUPO_COLOR_POR_TIPO[pieza.tipo];
  // pieza.tenible: las correas nuevas tienen color horneado en la textura
  // (igual que los juguetes, pero su tipo SÍ tiene grupo de color por el nodo
  // "Correa" de la escena) — sin este chequeo, tocarlas en modo "Colores"
  // abriría un selector que no haría nada útil.
  if (grupoColorDelTipo != null && pieza.tenible) GRUPO_COLOR_POR_NODO[piezaId] = grupoColorDelTipo;
}

// Aislado y memoizado para que un re-render del padre (p.ej. al cambiar
// `ultimo`/`texturaUri`) no vuelva a renderizar la escena 3D: si `model` no
// cambia de identidad, React.memo evita tocar FilamentView/ModelRenderer y
// así no hay parpadeo.
const SceneCanvas = React.memo(function SceneCanvas({
  model,
}: {
  model: ReturnType<typeof useModel>;
}) {
  return (
    // Sin Skybox: FilamentView queda transparente (enableTransparentRendering,
    // true por defecto) y se ve el fondo de la Tienda (Image o color liso)
    // pintado detrás, a nivel de toda la pantalla (ver archivoFondo en
    // Scene3DPocScreen, más abajo).
    <FilamentView style={styles.filamentView}>
      <DefaultLight />
      <Light type="directional" intensity={20_000} colorKelvin={6_500} direction={[-0.6, -1, -0.8]} />
      <ModelRenderer model={model} />
    </FilamentView>
  );
});

// --- Cámara fija (vista frontal un poco girada; se ve la correa colgada del mueble) ---
const TARGET: [number, number, number] = [0.02, 0.3, 0];
const BASE_YAW = -1.69; // rad, alrededor del eje Y
const BASE_PITCH = 0.46; // rad, inclinación hacia abajo
// DIST_INICIAL algo mayor que antes (2.6) para que la escena se vea un poco
// más pequeña y deje ver más fondo de la Tienda alrededor (ver archivoFondo).
const DIST_INICIAL = 3.2; // metros
const DIST_MIN = 1.0; // zoom máximo (de cerca, bien)
const DIST_MAX = 3.6; // zoom mínimo (de lejos no hace falta tanto)
const FOCAL_MM = 28;
// Paneo con 1 dedo: acotado para no perder el encuadre frontal (antes, con
// órbita libre, la cámara podía quedar boca abajo y tapar la correa), pero con
// margen suficiente para recolocar en pantalla algo que el zoom dejó al borde.
// BASE_PITCH (0.46 rad) ± PAN_PITCH_LIMIT se queda entre ~0.08 y ~0.84 rad,
// lejos tanto del suelo (0 rad) como del cenit (π/2 rad).
const PAN_YAW_LIMIT = 0.65; // rad, ±~37°
const PAN_PITCH_LIMIT = 0.38; // rad, ±~22°
const PAN_SPEED = 0.0025;
// A partir de este punto del límite (0..1) el paneo empieza a frenarse en vez
// de parar en seco (ver amortiguarCercaLimite).
const ZONA_RESISTENCIA_PANEO = 0.7;
// El paneo de 1 dedo, además de orbitar (yaw/pitch arriba), desplaza el punto
// al que mira la cámara (TARGET) dentro de la habitación: antes, al hacer
// zoom cerca de un objeto que no fuera TARGET (la percha, la cartilla...), no
// había forma de "moverse" a otra zona sin alejar el zoom primero, porque
// orbitar alrededor de un punto fijo no acerca a lo que está lejos de él. El
// desplazamiento se calcula en ejes de CÁMARA (no del mundo: con
// BASE_YAW≈-1.69 el eje horizontal de pantalla no coincide con X del mundo),
// y su peso crece cuanto más cerca está el zoom (ver panPeso en
// panResponder), para no tocar la sensación ya afinada del giro a distancia
// normal. Límites: X/Z conservadores (habitación de ~1.27×1.27 m, TARGET
// cerca del centro); Y asimétrico porque TARGET.y=0.3 no está centrado en la
// habitación (suelo≈0, techo≈1.2).
const TARGET_PAN_LIMIT_X = 0.55; // metros
const TARGET_PAN_LIMIT_Z = 0.55; // metros
const TARGET_PAN_LIMIT_Y_MIN = -0.25; // metros (TARGET.y + esto = 0.05, cerca del suelo)
const TARGET_PAN_LIMIT_Y_MAX = 0.6; // metros (TARGET.y + esto = 0.9, dentro de la pared)
// m por "unidad de zoom": el desplazamiento real por píxel es esto por la
// distancia actual de la cámara (ver k en panResponder), para que se note
// igual de rápido estando lejos que cerca. Pendiente de afinar en el móvil,
// igual que el signo de cada eje.
const TARGET_PAN_SPEED_POR_METRO = 0.0008;

// Aplica `delta` a `valor` con resistencia progresiva cerca de ±limite: según
// valor se acerca al límite EN LA DIRECCIÓN de delta, el propio delta se
// amortigua (menos movimiento cuanto más cerca del borde, casi nulo justo en
// el límite); alejarse del límite siempre se mueve a velocidad normal. El
// clamp final es solo una red de seguridad (la amortiguación ya debería dejar
// el resultado dentro de rango).
function amortiguarCercaLimite(valor: number, delta: number, limite: number): number {
  'worklet';
  const seAlejaDelLimite = delta !== 0 && Math.sign(delta) !== Math.sign(valor);
  let factor = 1;
  if (!seAlejaDelLimite) {
    const progreso = Math.min(1, Math.abs(valor) / limite);
    if (progreso > ZONA_RESISTENCIA_PANEO) {
      const progresoEnZona = (progreso - ZONA_RESISTENCIA_PANEO) / (1 - ZONA_RESISTENCIA_PANEO);
      factor = 1 - Math.pow(progresoEnZona, 2);
    }
  }
  return Math.min(limite, Math.max(-limite, valor + delta * factor));
}

// Igual que amortiguarCercaLimite, pero para un rango [minimo, maximo] que no
// está centrado en 0 (ver TARGET_PAN_LIMIT_Y_*): reutiliza la misma función
// desplazando al centro del rango y volviendo a desplazar el resultado.
function amortiguarCercaLimiteEntre(valor: number, delta: number, minimo: number, maximo: number): number {
  'worklet';
  const centro = (minimo + maximo) / 2;
  const medioRango = (maximo - minimo) / 2;
  return centro + amortiguarCercaLimite(valor - centro, delta, medioRango);
}

// Fondo "gris" de la Tienda (id FONDO_DEFECTO): color liso, el mismo que
// pintaba el Skybox antes de que los fondos de imagen existieran.
const COLOR_FONDO_GRIS = '#E6E6E6';
// Las acciones requieren doble toque sobre el mismo objeto (un solo toque es
// muy fácil de disparar sin querer al panear/hacer zoom cerca de un objeto).
const DOBLE_TOQUE_MS = 400;
// Por encima de este movimiento (en puntos) el gesto ya es paneo, no toque:
// no se intenta detectar ningún objeto al soltar.
const UMBRAL_TOQUE_PX = 10;
// El toque se resuelve por raycasting exacto en el píxel soltado
// (view.pickEntity), sin margen. Objetos finos en pantalla —sobre todo la
// correa colgada— son fáciles de errar por pocos píxeles. Si el punto exacto
// no acierta a nada, se reintenta en un pequeño anillo alrededor antes de
// darlo por "nada tocado".
const RADIO_TOQUE_EXTRA_PX = 22;
// Swipe horizontal (1 dedo) para cambiar de mascota (ver panResponderMascota
// en Scene3DPocScreen): rápido (menos de DURACION_SWIPE_MS) y bastante
// horizontal (más del doble de dx que de dy); si no, no cambia de mascota.
const UMBRAL_SWIPE_PX = 80;
const DURACION_SWIPE_MS = 400;
const DESPLAZAMIENTOS_TOQUE_EXTRA: [number, number][] = [
  [-RADIO_TOQUE_EXTRA_PX, 0],
  [RADIO_TOQUE_EXTRA_PX, 0],
  [0, -RADIO_TOQUE_EXTRA_PX],
  [0, RADIO_TOQUE_EXTRA_PX],
  [-RADIO_TOQUE_EXTRA_PX, -RADIO_TOQUE_EXTRA_PX],
  [RADIO_TOQUE_EXTRA_PX, -RADIO_TOQUE_EXTRA_PX],
  [-RADIO_TOQUE_EXTRA_PX, RADIO_TOQUE_EXTRA_PX],
  [RADIO_TOQUE_EXTRA_PX, RADIO_TOQUE_EXTRA_PX],
];

// --- Cuadro con el nombre (pintado como textura, no overlay) ---
// El nombre se dibuja una vez en una imagen (ver petNamePanelTexture.ts) y se
// aplica como baseColorMap del material Cuadro_panel (cara frontal del
// panel, UV 0..1) cuando cambia el nombre o el color. Nada por fotograma.
const MATERIAL_PANEL_CUADRO = 'Cuadro_panel';
const NODO_CUADRO = 'Cuadro';
const COLOR_NOMBRE_DEFECTO = '#333333';

// --- Muebles intercambiables (ver contrato-piezas.md sección 4) ---
// Botiquin/Cartilla son nodos FIJOS de la escena (no piezas de catálogo, como
// Cama/Mueble sí lo son): al elegir un mueble de catálogo se mueven a los
// anclajes que trae ESE mueble (pieza.slots_gltf_m, ya en glTF, ver
// catalogoTienda); al volver al mueble original (mueble_actual, sin entrada
// en piezasMascota) se restauran aquí mismo, a mano, porque mueble_actual no
// tiene glb propio (glb:null, viene ya en escena-perro-manga.glb) y por tanto
// no tiene slots_gltf_m en el catálogo.
const NODO_BOTIQUIN = 'Botiquin';
const NODO_CARTILLA = 'Cartilla';
const BOTIQUIN_DEFECTO_GLTF: [number, number, number] = [0.4961, 0.4388, 0.3531];
const CARTILLA_DEFECTO_GLTF: [number, number, number] = [0.486, 0.4529, 0.5002];

// baseColorFactor es un uniform en espacio LINEAL (convención PBR/glTF); los
// hex de la paleta son sRGB (lo normal en un selector de color), así que hay
// que convertir antes de aplicarlo o el color sale más oscuro/lavado de lo
// esperado. Funciones 'worklet' porque se llaman desde dentro de otro
// worklet (ColoresPersonalizados), igual que applyMaterialParameters en
// react-native-filament/src/react/EntitySelector.tsx.
function canalSRGBALineal(c: number): number {
  'worklet';
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexALinealFloat4(hex: string): [number, number, number, number] {
  'worklet';
  const limpio = hex.replace('#', '');
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  return [canalSRGBALineal(r), canalSRGBALineal(g), canalSRGBALineal(b), 1];
}

// Aplica el mapa grupo -> hex a sus entidades. Un único componente (no uno
// por nodo) para que un solo useWorkletEffect reaplique todo el mapa cuando
// cambia, y también al cargar la escena para restaurar lo guardado.
// entidadesPorGrupo se resuelve en el hilo JS (useMemo en Scene3DPocContent,
// igual que cuadroEntity); aquí solo se tocan renderableManager/materiales,
// que requieren el hilo del motor (useWorkletEffect), igual que PanelNombreTextura.
function ColoresPersonalizados({
  entidadesPorGrupo,
  colores,
  defectoPorMaterial,
  gruposForzadosBlanco,
}: {
  entidadesPorGrupo: Record<string, { entity: Entity; soloMaterial?: string }[]>;
  colores: Record<string, string>;
  // Ver DEFECTO_LINEAL_POR_MATERIAL_EFECTIVO: Cama/Mueble/Alfombra/Plato
  // restablecen a blanco en vez de al color de fábrica del material base.
  defectoPorMaterial: Record<string, [number, number, number, number]>;
  // Grupos que van SIEMPRE en blanco (ver GRUPOS_FORZADOS_BLANCO_EN_MANGA): a
  // diferencia del resto, aquí se ignora cualquier valor de `colores`.
  gruposForzadosBlanco: string[];
}) {
  const { renderableManager } = useFilamentContext();
  useWorkletEffect(() => {
    'worklet';
    for (const grupo of gruposForzadosBlanco) {
      const entidades = entidadesPorGrupo[grupo];
      if (entidades == null) continue;
      for (const { entity, soloMaterial } of entidades) {
        const numPrimitivas = renderableManager.getPrimitiveCount(entity);
        for (let i = 0; i < numPrimitivas; i++) {
          const materialInstance = renderableManager.getMaterialInstanceAt(entity, i);
          if (materialInstance.name === MATERIAL_SIN_TINTE) continue;
          if (soloMaterial != null && materialInstance.name !== soloMaterial) continue;
          materialInstance.setFloat4Parameter('baseColorFactor', DEFECTO_LINEAL_BLANCO);
        }
      }
    }
    for (const grupo in colores) {
      if (gruposForzadosBlanco.includes(grupo)) continue;
      const entidades = entidadesPorGrupo[grupo];
      if (entidades == null) continue;
      const valor = colores[grupo];
      // RESTABLECER: cada material vuelve a SU PROPIO color por defecto (no a
      // un único hex para todo el grupo, porque p.ej. Mueble_mat y
      // Mueble_mat2 traen defectos distintos), leído de defectoPorMaterial
      // (blanco solo si ese material no tiene color propio, p.ej. los
      // "multiplicativos").
      const esRestablecer = valor === RESTABLECER;
      const factor = esRestablecer ? null : hexALinealFloat4(valor);
      for (const { entity, soloMaterial } of entidades) {
        const numPrimitivas = renderableManager.getPrimitiveCount(entity);
        for (let i = 0; i < numPrimitivas; i++) {
          const materialInstance = renderableManager.getMaterialInstanceAt(entity, i);
          if (materialInstance.name === MATERIAL_SIN_TINTE) continue;
          if (soloMaterial != null && materialInstance.name !== soloMaterial) continue;
          if (esRestablecer) {
            const defecto = defectoPorMaterial[materialInstance.name] ?? DEFECTO_LINEAL_BLANCO;
            materialInstance.setFloat4Parameter('baseColorFactor', defecto);
            continue;
          }
          if (factor != null) materialInstance.setFloat4Parameter('baseColorFactor', factor);
        }
      }
    }
  });
  return null;
}

// Aplica una textura (ya resuelta a un id real del catálogo, nunca un
// sentinel) a todos los materiales de un grupo de textura. Un componente por
// grupo (no uno para todo el mapa, como ColoresPersonalizados) porque aquí
// SÍ hace falta un hook por imagen (useBuffer): el número de grupos de
// textura es fijo (vienen del catálogo), así que montar un componente por
// grupo no viola las reglas de hooks. changeMaterialTextureMap ya recibe el
// nombre del material, así que no hace falta recorrer primitivas a mano
// como en ColoresPersonalizados.
function TexturaPersonalizada({
  entidades,
  texturaId,
}: {
  entidades: { entity: Entity; material: string }[];
  texturaId: string;
}) {
  const { renderableManager } = useFilamentContext();
  const buffer = useBuffer({ source: archivoPorTexturaId(texturaId) });
  useWorkletEffect(() => {
    'worklet';
    if (buffer == null) return;
    for (const { entity, material } of entidades) {
      renderableManager.changeMaterialTextureMap(entity, material, buffer, 'sRGB');
    }
  });
  return null;
}

// Carga una pieza de catálogo (p.ej. una cama de prueba) y la añade a la
// escena en el sitio que ya trae su propio nodo raíz (ver ARCHIVO_PIEZA).
// Montado con key={piezaId} por el padre: cambiar de pieza desmonta esta
// instancia y monta una nueva, así que useModel (vía useDisposableResource)
// libera el asset/buffer anterior él mismo al desmontar — no hay que liberar
// nada a mano aquí ni arriesgarse al "FilamentBuffer already released" de
// intentarlo dos veces.
function PiezaCatalogoActiva({
  tipo,
  piezaId,
  onEntidadLista,
  slotJuguete,
}: {
  tipo: string;
  piezaId: string;
  // Debe ser una función de identidad ESTABLE entre renders (p.ej. un setState
  // directamente, o un useCallback con deps vacías): el padre la pasaba antes
  // envuelta en un arrow function inline ((entity) => asignar(tipo, entity)),
  // una identidad nueva en cada render; al estar en las deps de este efecto,
  // eso lo reejecutaba en cada render del padre -> setState -> otro render ->
  // otro arrow nuevo -> bucle infinito (visto en el móvil al pulsar "Equipar":
  // cerraba la app). Por eso aquí se recibe `tipo` como prop aparte, en vez de
  // capturarlo en un cierre nuevo por instancia.
  onEntidadLista: (tipo: string, entity: Entity | null) => void;
  // Solo para juguetes (tipo === "juguete_1/2/3"): la posición real del slot
  // destino se lee del motor en runtime (nunca hardcodeada: ver
  // NOMBRES_SLOT_JUGUETE). `escala` encoge el juguete si no cabe en el radio
  // del slot (ver escalaJuguete). `rotY` es el ángulo guardado (grados,
  // múltiplos de 45) alrededor del eje Y (ver "Girar" en la hoja del juguete).
  slotJuguete?: { entidadSlotDestino: Entity; escala: number; rotY: number };
}) {
  const model = useModel(ARCHIVO_PIEZA[piezaId], { addToScene: true });
  const { transformManager } = useFilamentContext();
  useEffect(() => {
    if (model.state !== 'loaded') return;
    const entity = model.asset.getFirstEntityByName(piezaId) ?? null;
    onEntidadLista(tipo, entity);
    return () => onEntidadLista(tipo, null);
    // model.asset se omite de las deps a propósito (mismo motivo que `model`
    // en Scene3DPocContent): es un objeto nuevo en cada render; model.state
    // ya captura la única transición que importa (loading -> loaded).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.state, piezaId, tipo, onEntidadLista]);

  const entidadPropia = model.state === 'loaded' ? (model.asset.getFirstEntityByName(piezaId) ?? null) : null;
  useWorkletEffect(() => {
    'worklet';
    if (entidadPropia == null || slotJuguete == null) return;
    const { entidadSlotDestino, escala, rotY } = slotJuguete;
    // TransformManager solo se puede tocar desde el hilo del motor (igual que
    // RenderableManager/MaterialInstance, ver PanelNombreTextura más abajo).
    // Se reconstruye el transform ENTERO (en vez de componer
    // setEntityPosition + setEntityScale con multiplyCurrent) a propósito:
    // encadenar las dos con multiplyCurrent aplica la escala DESPUÉS de la
    // traslación ya puesta, así que también encoge la posición hacia el
    // origen del mundo (el juguete acababa mal colocado/invisible); además,
    // el nodo raíz del glb ya trae una traslación horneada (la del
    // Slot_Juguete_1) que hay que anular, no acumular. Orden correcto:
    // escalar y girar primero alrededor del propio origen del juguete (como
    // está modelado) y LUEGO trasladarlo al slot: cada llamada devuelve
    // X(args) * matrizActual, así que partiendo de Identidad, Scale(escala),
    // Rotate(rotY) y Translate(destino) dan T(destino) * R(rotY) * S(escala)
    // — se escala y gira sobre el propio centro, y solo entonces se mueve al
    // slot, sin desplazarse al girar.
    const destino = transformManager.getWorldTransform(entidadSlotDestino).translation;
    let transform = transformManager.createIdentityMatrix();
    if (escala !== 1) transform = transform.scaling([escala, escala, escala]);
    if (rotY !== 0) transform = transform.rotate((rotY * Math.PI) / 180, [0, 1, 0]);
    transform = transform.translate(destino);
    transformManager.setTransform(entidadPropia, transform);
  });
  return null;
}

/**
 * POC temporal: escena 3D del perro cargada con react-native-filament.
 * Elimínese junto con la entrada de navegación temporal en App.tsx cuando la Fase 0 esté validada.
 *
 * - Cámara fija en vista frontal (sin balanceo automático): solo se mueve por
 *   gesto del usuario y se queda donde la deje. 1 dedo = paneo acotado (no
 *   puede girar lo bastante para perder el encuadre frontal), con resistencia
 *   progresiva cerca de los límites; 2 dedos = zoom (pellizco), con límites.
 *   El cambio de mascota por swipe no vive en esta escena (ver
 *   panResponderMascota en Scene3DPocScreen): está acotado al selector con el
 *   nombre en la parte inferior, para no competir con el paneo de la cámara.
 * - Comida/medicina/paseo navegan a la pantalla real; deposiciones abre el
 *   mismo DroppingFormModal/caso de uso que ProfileScreen (sin tocarlo).
 *   El resto (perfil, historial) todavía solo muestra el nombre de la acción
 *   como texto, pendiente de conectar (ver pet-tracker-3d-home-redesign en memoria).
 * - Cada acción requiere doble toque sobre el mismo objeto (un solo toque solo
 *   muestra una pista); evita disparos accidentales al panear/hacer zoom.
 * - Las cajas Hit_* (zonas de toque) se quitan de la escena para que no se vean.
 */
function Scene3DPocContent({
  onAccion,
  nombreMascota,
  colorNombre,
  nombreListo,
  modo,
  onSeleccionEspecial,
  coloresMascota,
  texturasMascota,
  piezasMascota,
  rotacionesMascota,
  petId,
}: {
  onAccion: (nombre: string, accion: string | undefined, confirmado: boolean) => void;
  nombreMascota: string;
  colorNombre: string;
  // Evita pintar primero con el '' por defecto (mientras useActivePet carga)
  // y enseguida con el nombre real: solo se pinta cuando ya hay mascota cargada.
  nombreListo: boolean;
  // "normal": doble toque ejecuta la acción de siempre. "colores"/"texturas":
  // un solo toque selecciona el objeto en vez de ejecutar nada.
  modo: 'normal' | 'colores' | 'texturas';
  onSeleccionEspecial: (id: string | null, nombreNodo: string) => void;
  coloresMascota: Record<string, string>;
  texturasMascota: Record<string, string>;
  // tipo de pieza (cama, mueble...) -> id_pieza elegido para sustituirla; solo
  // tiene entrada para los tipos con una pieza DISTINTA de la original activa.
  piezasMascota: Record<string, string>;
  // Solo para grupos "juguete_1/2/3": ángulo guardado (grados, múltiplos de
  // 45) de la pieza en ese slot; sin entrada equivale a 0 (ver
  // PiezaCatalogoActiva/slotJuguete).
  rotacionesMascota: Record<string, number>;
  // Cambia (junto con nombreMascota/colorNombre/etc., todos ya por mascota)
  // para reiniciar el encuadre (yaw/pitchOffset) al cambiar de mascota.
  petId: string;
}) {
  // useModel() devuelve un objeto nuevo en cada render aunque su contenido
  // (asset/rootEntity/boundingBox) sea estable; de ahí el parpadeo: cualquier
  // efecto o memo con `model` entero en sus deps se disparaba en cada
  // renderizado (30/seg por el overlay). `modelAsset` es la parte que de
  // verdad cambia solo cuando el modelo cambia, y `modeloEstable` es la
  // versión memoizada que se pasa a SceneCanvas (React.memo) para que sus
  // props no cambien de identidad sin motivo.
  const model = useModel(sceneAsset, { addToScene: false });
  const modelAsset = model.state === 'loaded' ? model.asset : null;
  // `model` se omite a propósito de las deps: es un objeto nuevo en cada
  // render (ver comentario arriba), así que incluirlo anularía la memoización
  // que se busca aquí. state/modelAsset ya capturan todo lo que de verdad cambia.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const modeloEstable = useMemo(() => model, [model.state, modelAsset]);
  const { scene, nameComponentManager, camera, view, choreographer, transformManager } = useFilamentContext();

  // Pausa el dibujado mientras esta pestaña no está en primer plano (p.ej. la
  // Tienda apilada por encima): la escena sigue montada (no se pierde ningún
  // estado/entidad), pero no se gasta GPU dibujando fotogramas que no se ven.
  const enFoco = useIsFocused();
  useEffect(() => {
    if (enFoco) choreographer.start();
    else choreographer.stop();
  }, [enFoco, choreographer]);

  // Añadir a la escena todas las entidades menos las zonas de toque
  useEffect(() => {
    if (modelAsset == null) return;
    const asset = modelAsset;
    const hitIds = new Set(
      NODOS_HIT.map((n) => asset.getFirstEntityByName(n)?.id).filter((id): id is number => id != null)
    );
    const visibles = asset.getEntities().filter((e) => !hitIds.has(e.id));
    scene.addEntities(visibles);
    return () => scene.removeEntities(visibles);
  }, [modelAsset, scene]);

  // --- Báscula (pieza fija, siempre cargada, sin slot: ver basculaAsset) ---
  const modelBascula = useModel(basculaAsset, { addToScene: false });
  const basculaAssetCargado = modelBascula.state === 'loaded' ? modelBascula.asset : null;
  // Igual que el efecto de arriba: se añade todo menos Hit_Bascula (zona de
  // toque invisible). basculaAsset es un require() estático siempre igual
  // (no depende de la mascota activa), así que esto nunca se desmonta/
  // remonta al cambiar de mascota.
  useEffect(() => {
    if (basculaAssetCargado == null) return;
    const asset = basculaAssetCargado;
    const hitEntity = asset.getFirstEntityByName('Hit_Bascula');
    const visibles = asset.getEntities().filter((e) => e.id !== hitEntity?.id);
    scene.addEntities(visibles);
    return () => scene.removeEntities(visibles);
  }, [basculaAssetCargado, scene]);
  const basculaEntity = basculaAssetCargado?.getFirstEntityByName('bascula') ?? null;

  // --- Percha (pieza fija, siempre cargada, sin slot: ver perchaAsset) ---
  const modelPercha = useModel(perchaAsset, { addToScene: false });
  const perchaAssetCargado = modelPercha.state === 'loaded' ? modelPercha.asset : null;
  // Sin Hit_* que excluir aquí (percha no tiene ninguno): se añade todo, los
  // dos empties Slot_Correa_1/2 incluidos (no renderizan, pero así su
  // transform ya queda disponible para cuando se active el reparto por
  // slots). Igual que basculaAsset, perchaAsset es un require() estático
  // siempre igual: nunca se desmonta/remonta al cambiar de mascota.
  useEffect(() => {
    if (perchaAssetCargado == null) return;
    const asset = perchaAssetCargado;
    const visibles = asset.getEntities();
    scene.addEntities(visibles);
    return () => scene.removeEntities(visibles);
  }, [perchaAssetCargado, scene]);
  const perchaEntity = perchaAssetCargado?.getFirstEntityByName('percha') ?? null;

  // Mientras un tipo tenga una pieza de catálogo activa (ver
  // PiezaCatalogoActiva más abajo), se quitan de la escena los nodos
  // originales de ese tipo (NODOS_ESCENA_POR_TIPO) para que no se solapen con
  // ella; al dejar de estar activa (o desmontar) se restauran.
  const tiposActivos = Object.keys(piezasMascota).join(',');
  useEffect(() => {
    if (modelAsset == null) return;
    const asset = modelAsset;
    const ocultados: Entity[] = [];
    for (const tipo of tiposActivos === '' ? [] : tiposActivos.split(',')) {
      for (const nodo of NODOS_ESCENA_POR_TIPO[tipo] ?? []) {
        const entity = asset.getFirstEntityByName(nodo);
        if (entity != null) ocultados.push(entity);
      }
    }
    if (ocultados.length === 0) return;
    scene.removeEntities(ocultados);
    return () => scene.addEntities(ocultados);
  }, [modelAsset, scene, tiposActivos]);

  // Entity de cada pieza activa (la rellena PiezaCatalogoActiva cuando su glb
  // ya cargó), por tipo; sin entrada tanto si no hay pieza elegida para ese
  // tipo como si la elegida aún está cargando. Se usa para que Colores tiña
  // la pieza (ver entidadesPorGrupo), no el material original de la escena.
  const [entidadPorTipo, setEntidadPorTipo] = useState<Record<string, Entity>>({});
  const asignarEntidadTipo = useCallback((tipo: string, entity: Entity | null) => {
    setEntidadPorTipo((prev) => {
      if (entity != null) return { ...prev, [tipo]: entity };
      if (prev[tipo] == null) return prev;
      const { [tipo]: _quitada, ...resto } = prev;
      return resto;
    });
  }, []);

  const ultimoToque = useRef<{ nombre: string; hora: number } | null>(null);
  const manejarToqueEntidad = useCallback(
    (nombre: string) => {
      // En Colores/Texturas, tocar un objeto siempre selecciona (nunca
      // ejecuta su acción normal, aunque la tenga, p.ej. la Correa).
      if (modo !== 'normal') {
        const id = modo === 'colores' ? GRUPO_COLOR_POR_NODO[nombre] : GRUPO_TEXTURA_POR_NODO[nombre];
        onSeleccionEspecial(id ?? null, nombre);
        return;
      }
      // Los juguetes no tienen entrada en ACCION_POR_NODO (no son tiñibles ni
      // tienen un nodo "de serie" en la escena, ver registro de ARCHIVO_PIEZA
      // más arriba): su nombre de entidad es su propio piezaId, así que se
      // detectan por tipo de catálogo en vez de por el JSON de la escena.
      const accion = ACCION_POR_NODO[nombre] ?? (PIEZA_POR_ID[nombre]?.tipo === 'juguete' ? 'juguete' : undefined);
      const ahora = Date.now();
      const esDobleToque =
        ultimoToque.current?.nombre === nombre && ahora - ultimoToque.current.hora < DOBLE_TOQUE_MS;
      console.log('[POC3D] toque en', nombre, '->', accion ?? 'decorativo', esDobleToque ? '(confirmado)' : '');
      if (esDobleToque) {
        ultimoToque.current = null;
        onAccion(nombre, accion, true);
      } else {
        ultimoToque.current = { nombre, hora: ahora };
        onAccion(nombre, accion, false);
      }
    },
    [onAccion, modo, onSeleccionEspecial]
  );

  // Hecho a mano (en vez de pasar onPress a ModelRenderer) para poder
  // reintentar el raycasting en varios puntos: view.pickEntity solo acierta
  // en el píxel exacto, y la correa es demasiado fina para depender de eso.
  const intentarToque = useCallback(
    async (x: number, y: number) => {
      const nombrePicado = (entity: Awaited<ReturnType<typeof view.pickEntity>>) =>
        entity == null ? null : nameComponentManager.getEntityName(entity) ?? '(sin nombre)';

      const nombreCentro = nombrePicado(await view.pickEntity(x, y));
      if (nombreCentro != null) {
        manejarToqueEntidad(nombreCentro);
        return;
      }
      const resultados = await Promise.all(
        DESPLAZAMIENTOS_TOQUE_EXTRA.map(([dx, dy]) => view.pickEntity(x + dx, y + dy))
      );
      for (const entidad of resultados) {
        const nombre = nombrePicado(entidad);
        if (nombre != null) {
          manejarToqueEntidad(nombre);
          return;
        }
      }
    },
    [view, nameComponentManager, manejarToqueEntidad]
  );

  // Distancia de la cámara (la cambia el pellizco desde JS y la lee el hilo de render)
  const distancia = useSharedValue(DIST_INICIAL);
  // Paneo con 1 dedo, ya acotado a ±PAN_*_LIMIT al escribirlo (ver panResponder)
  const yawOffset = useSharedValue(0);
  const pitchOffset = useSharedValue(0);
  // Desplazamiento 3D del punto al que mira la cámara (TARGET), también
  // acotado a ±TARGET_PAN_LIMIT_* al escribirlo (ver panResponder/
  // amortiguarCercaLimite(Entre)).
  const targetOffsetX = useSharedValue(0);
  const targetOffsetY = useSharedValue(0);
  const targetOffsetZ = useSharedValue(0);
  const aspectoPrevio = useSharedValue(0);

  // Al cambiar de mascota (swipe u otro medio) vuelve al encuadre frontal: un
  // paneo dejado a medias con la mascota anterior no debe "heredarse".
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    yawOffset.value = 0;
    // eslint-disable-next-line react-hooks/immutability
    pitchOffset.value = 0;
    // eslint-disable-next-line react-hooks/immutability
    targetOffsetX.value = 0;
    // eslint-disable-next-line react-hooks/immutability
    targetOffsetY.value = 0;
    // eslint-disable-next-line react-hooks/immutability
    targetOffsetZ.value = 0;
  }, [petId, yawOffset, pitchOffset, targetOffsetX, targetOffsetY, targetOffsetZ]);

  // Entity del Cuadro, para aplicarle la textura del nombre (ver más abajo) y
  // para que el entity exista antes de generarla.
  const cuadroEntity = useMemo(() => modelAsset?.getFirstEntityByName(NODO_CUADRO) ?? null, [modelAsset]);
  // Con un cuadro de catálogo equipado (ver entidadPorTipo, lo rellena
  // PiezaCatalogoActiva cuando su glb ya cargó), el nombre se pinta sobre SU
  // Cuadro_panel, no el de la escena base: cada glb de catálogo trae su
  // propio Cuadro_panel con la misma UV, así que el mismo PNG sirve para
  // cualquiera de los dos sin cambiar petNamePanelTexture.
  const cuadroActivoEntity = entidadPorTipo['cuadro'] ?? cuadroEntity;

  // --- Mueble intercambiable: recoloca Botiquin/Cartilla en los anclajes del
  // mueble activo (o en su posición por defecto si no hay ninguno elegido).
  // Ver NODO_BOTIQUIN/NODO_CARTILLA/BOTIQUIN_DEFECTO_GLTF/CARTILLA_DEFECTO_GLTF.
  const botiquinEntity = useMemo(() => modelAsset?.getFirstEntityByName(NODO_BOTIQUIN) ?? null, [modelAsset]);
  const cartillaEntity = useMemo(() => modelAsset?.getFirstEntityByName(NODO_CARTILLA) ?? null, [modelAsset]);
  const muebleActivoId = piezasMascota['mueble'];
  // Solo las piezas de catálogo con glb propio traen slots_gltf_m (ver
  // catalogoTienda); mueble_actual (glb:null) no tiene, así que cae a los
  // valores por defecto de arriba, igual que si no hubiera ninguna entrada.
  const slotsMuebleActivo = useMemo(
    () => (muebleActivoId != null ? (PIEZA_POR_ID[muebleActivoId]?.slots_gltf_m ?? null) : null),
    [muebleActivoId]
  );
  useWorkletEffect(() => {
    'worklet';
    if (botiquinEntity == null || cartillaEntity == null) return;
    const posBotiquin = slotsMuebleActivo?.botiquin ?? BOTIQUIN_DEFECTO_GLTF;
    const posCartilla = slotsMuebleActivo?.cartilla ?? CARTILLA_DEFECTO_GLTF;
    transformManager.setTransform(botiquinEntity, transformManager.createIdentityMatrix().translate(posBotiquin));
    transformManager.setTransform(cartillaEntity, transformManager.createIdentityMatrix().translate(posCartilla));
  });

  // Entities de cada grupo de color, resueltas una vez al cargar el modelo
  // (en el hilo JS, igual que cuadroEntity); ColoresPersonalizados solo toca
  // renderableManager/materiales dentro de su propio worklet.
  const entidadesPorGrupo = useMemo(() => {
    if (modelAsset == null) return {};
    const resultado: Record<string, { entity: Entity; soloMaterial?: string }[]> = {};
    for (const grupo in NODOS_POR_GRUPO_COLOR) {
      const lista: { entity: Entity; soloMaterial?: string }[] = [];
      for (const n of NODOS_POR_GRUPO_COLOR[grupo]) {
        const entity = modelAsset.getFirstEntityByName(n.nodo);
        if (entity != null) lista.push({ entity, soloMaterial: n.soloMaterial });
      }
      if (lista.length > 0) resultado[grupo] = lista;
    }
    // Con una pieza de catálogo activa y ya cargada, su propio material (no
    // el de la escena base) es el que debe teñir Colores. Solo para tipos
    // realmente colorables (ver GRUPO_COLOR_POR_TIPO: "juguete" no tiene
    // entrada a propósito, no se tiñe ni aparece en Colores).
    // soloMaterial: pieza.material_marco (solo cuadros, ver catalogoTienda) —
    // sin esto, un cuadro de catálogo teñiría también Cuadro_panel (donde se
    // pinta el nombre) al no tener ningún soloMaterial propio como sí tiene
    // el Cuadro de la escena base (editable:"color_marco" -> 'Cuadro_marco').
    for (const tipo in entidadPorTipo) {
      const grupo = GRUPO_COLOR_POR_TIPO[tipo];
      if (grupo == null) continue;
      const pieza = PIEZA_POR_ID[piezasMascota[tipo]];
      resultado[grupo] = [{ entity: entidadPorTipo[tipo], soloMaterial: pieza?.material_marco }];
    }
    // La báscula y la percha viven en su propio modelo (basculaAsset/
    // perchaAsset), no en modelAsset: su entity nunca sale del bucle de
    // arriba, hay que añadirlas a mano.
    if (basculaEntity != null) resultado['bascula'] = [{ entity: basculaEntity }];
    if (perchaEntity != null) resultado['percha'] = [{ entity: perchaEntity }];
    return resultado;
  }, [modelAsset, entidadPorTipo, basculaEntity, perchaEntity, piezasMascota]);

  // Defectos de Restablecer en Colores (ver DEFECTO_LINEAL_POR_MATERIAL_EFECTIVO).
  const defectoPorMaterial = DEFECTO_LINEAL_POR_MATERIAL_EFECTIVO;
  // Dinámico (no la constante tal cual, ver TIPO_POR_GRUPO_COLOR más arriba):
  // un grupo como "Arenero" se excluye del forzado a blanco SOLO mientras la
  // pieza de catálogo activa para su tipo sea teñible (p.ej. arenero_cubierto);
  // sin pieza activa, o con una no teñible (p.ej. arenero_piedra), se queda
  // forzado a blanco como el resto.
  const gruposForzadosBlanco = useMemo(
    () =>
      GRUPOS_FORZADOS_BLANCO_EN_MANGA.filter((grupo) => {
        const tipo = TIPO_POR_GRUPO_COLOR[grupo];
        const pieza = tipo != null ? PIEZA_POR_ID[piezasMascota[tipo]] : undefined;
        return pieza?.tenible !== true;
      }),
    [piezasMascota]
  );

  // Igual que entidadesPorGrupo, pero para los grupos de textura del
  // catálogo (ver catalogoTexturas): aquí cada entrada ya lleva el nombre
  // exacto del material, porque changeMaterialTextureMap lo recibe directo.
  const entidadesPorGrupoTextura = useMemo(() => {
    if (modelAsset == null) return {};
    const resultado: Record<string, { entity: Entity; material: string }[]> = {};
    for (const grupo in catalogoTexturas.grupos) {
      const lista: { entity: Entity; material: string }[] = [];
      for (const material of catalogoTexturas.grupos[grupo].materiales) {
        const nodo = NODO_POR_MATERIAL[material];
        const entity = nodo != null ? modelAsset.getFirstEntityByName(nodo) : undefined;
        if (entity != null) lista.push({ entity, material });
      }
      if (lista.length > 0) resultado[grupo] = lista;
    }
    return resultado;
  }, [modelAsset]);

  // Entity de cada Slot_Juguete_N (ver NOMBRES_SLOT_JUGUETE); solo se resuelve
  // el nombre aquí (hilo JS, igual que cuadroEntity/entidadesPorGrupo). Las
  // posiciones reales se leen del motor dentro de PiezaCatalogoActiva, nunca aquí.
  const entidadPorSlotJuguete = useMemo(() => {
    if (modelAsset == null) return {};
    const resultado: Partial<Record<SlotJuguete, Entity>> = {};
    for (const slot of SLOTS_JUGUETE) {
      const nombreNodo = NOMBRES_SLOT_JUGUETE[slot - 1];
      const entity = nombreNodo != null ? modelAsset.getFirstEntityByName(nombreNodo) : undefined;
      if (entity != null) resultado[slot] = entity;
    }
    return resultado;
  }, [modelAsset]);

  // aspectoPrevio/distancia son useSharedValue de react-native-worklets-core:
  // mutar su .value desde un worklet es el uso previsto de la librería, no estado de React.
  // Sin balanceo automático: la cámara arranca quieta en BASE_YAW/BASE_PITCH y
  // solo se mueve por paneo/zoom del usuario (yawOffset/pitchOffset/distancia);
  // al soltar el dedo se queda donde está.
  RenderCallbackContext.useRenderCallback(() => {
    'worklet';
    const aspect = view.getAspectRatio();
    if (aspectoPrevio.value !== aspect) {
      // eslint-disable-next-line react-hooks/immutability
      aspectoPrevio.value = aspect;
      camera.setLensProjection(FOCAL_MM, aspect, 0.05, 50);
    }
    const yaw = BASE_YAW + yawOffset.value;
    const pitch = BASE_PITCH + pitchOffset.value;
    const d = distancia.value;
    // El punto al que mira la cámara ya no es siempre TARGET: el paneo de 1
    // dedo lo desplaza dentro de la habitación (ver TARGET_PAN_LIMIT_*), para
    // poder recorrerla de cerca sin tener que alejar el zoom.
    const target: [number, number, number] = [
      TARGET[0] + targetOffsetX.value,
      TARGET[1] + targetOffsetY.value,
      TARGET[2] + targetOffsetZ.value,
    ];
    const eyeX = target[0] + d * Math.cos(pitch) * Math.sin(yaw);
    const eyeY = target[1] + d * Math.sin(pitch);
    const eyeZ = target[2] + d * Math.cos(pitch) * Math.cos(yaw);
    camera.lookAt([eyeX, eyeY, eyeZ], target, [0, 1, 0]);
  }, [
    view,
    camera,
    distancia,
    yawOffset,
    pitchOffset,
    targetOffsetX,
    targetOffsetY,
    targetOffsetZ,
    aspectoPrevio,
  ]);

  // --- Nombre pintado en el Cuadro (textura, no overlay) ---
  // Se dibuja una vez al montar (con el nombre/color iniciales) y cada vez
  // que cambian nombreMascota/colorNombre (tras guardar en PetNameFormModal);
  // nunca en el callback de render de arriba. archivoActualRef guarda el PNG
  // vigente para borrarlo en cuanto lo sustituye uno nuevo (o al desmontar).
  const [texturaUri, setTexturaUri] = useState<string | undefined>(undefined);
  const archivoActualRef = useRef<File | null>(null);
  useEffect(() => {
    if (!nombreListo) return;
    try {
      const archivo = pintarPanelNombre(nombreMascota, colorNombre);
      archivoActualRef.current?.delete();
      archivoActualRef.current = archivo;
      setTexturaUri(archivo.uri);
    } catch (error) {
      console.warn('[POC3D] Error al pintar el nombre en el cuadro:', error);
    }
  }, [nombreMascota, colorNombre, nombreListo]);
  useEffect(() => {
    return () => {
      archivoActualRef.current?.delete();
      archivoActualRef.current = null;
    };
  }, []);

  // 1 dedo = paneo acotado (ver PAN_YAW_LIMIT/PAN_PITCH_LIMIT), continuo y
  // acumulado sobre la posición actual; 2 dedos = zoom (pellizco); 1 dedo sin
  // apenas moverse = toque (ver UMBRAL_TOQUE_PX) y se intenta recoger una acción.
  // El cambio de mascota por swipe YA NO vive aquí (antes competía con el
  // paneo en toda la pantalla y disparaba por error): ver panResponderMascota
  // en Scene3DPocScreen, acotado al selector con el nombre en la parte inferior.
  const pinchDistance = useRef<number | null>(null);
  const panTouch = useRef<{ x: number; y: number } | null>(null);
  const toqueActual = useRef<{ x: number; y: number; pageX: number; pageY: number; movido: boolean } | null>(null);
  const panResponder = useMemo(
    () =>
      // Los callbacks de PanResponder solo se ejecutan en gestos, nunca durante el render;
      // distancia/yawOffset/pitchOffset son useSharedValue, mutar su .value es el uso
      // previsto de la librería.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const touch = e.nativeEvent.touches[0];
          toqueActual.current =
            e.nativeEvent.touches.length === 1 && touch != null
              ? { x: touch.locationX, y: touch.locationY, pageX: touch.pageX, pageY: touch.pageY, movido: false }
              : null;
        },
        onPanResponderMove: (e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length >= 2) {
            panTouch.current = null;
            toqueActual.current = null;
            const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
            if (pinchDistance.current != null) {
              // Juntar dedos (dist baja) = alejar; separar = acercar
              const factor = pinchDistance.current / dist;
              // eslint-disable-next-line react-hooks/immutability
              distancia.value = Math.min(DIST_MAX, Math.max(DIST_MIN, distancia.value * factor));
            }
            pinchDistance.current = dist;
            return;
          }
          pinchDistance.current = null;
          const touch = touches[0];
          if (touch == null) return;
          if (toqueActual.current != null && !toqueActual.current.movido) {
            const dxToque = touch.pageX - toqueActual.current.pageX;
            const dyToque = touch.pageY - toqueActual.current.pageY;
            if (Math.hypot(dxToque, dyToque) > UMBRAL_TOQUE_PX) {
              toqueActual.current.movido = true;
            }
          }
          // El paneo se aplica siempre, de forma continua, acumulando sobre la
          // posición actual (nunca reiniciando por gesto). Signo invertido a
          // propósito ("agarrar" la escena): arrastrar arriba (dy<0) debe
          // verse por debajo (pitch baja), arrastrar a la derecha (dx>0) debe
          // girar la escena hacia la derecha (yaw baja).
          //
          // Además de orbitar, el mismo arrastre desplaza el punto al que
          // mira la cámara (targetOffsetX/Y/Z), en EJES DE CÁMARA (no del
          // mundo: con BASE_YAW≈-1.69 el eje horizontal de pantalla no
          // coincide con X del mundo) — "right" es el eje horizontal de
          // pantalla proyectado sobre el plano del suelo. panPeso mezcla
          // ambos efectos según el zoom: a DIST_INICIAL solo se orbita
          // (como antes), cuanto más cerca (hacia DIST_MIN) más se desplaza
          // el punto de mira, para poder recorrer la habitación de cerca sin
          // alejar el zoom. Signo/velocidad (TARGET_PAN_SPEED_POR_METRO)
          // pendientes de afinar en el móvil.
          if (panTouch.current != null) {
            const dx = touch.pageX - panTouch.current.x;
            const dy = touch.pageY - panTouch.current.y;
            const yawActual = BASE_YAW + yawOffset.value;
            const panPeso = Math.min(
              1,
              Math.max(0, (DIST_INICIAL - distancia.value) / (DIST_INICIAL - DIST_MIN))
            );
            const k = distancia.value * TARGET_PAN_SPEED_POR_METRO;
            const rightX = Math.cos(yawActual);
            const rightZ = -Math.sin(yawActual);
            // eslint-disable-next-line react-hooks/immutability
            yawOffset.value = amortiguarCercaLimite(
              yawOffset.value,
              -dx * PAN_SPEED * (1 - 0.7 * panPeso),
              PAN_YAW_LIMIT
            );
            // eslint-disable-next-line react-hooks/immutability
            pitchOffset.value = amortiguarCercaLimite(
              pitchOffset.value,
              dy * PAN_SPEED * (1 - 0.7 * panPeso),
              PAN_PITCH_LIMIT
            );
            // eslint-disable-next-line react-hooks/immutability
            targetOffsetX.value = amortiguarCercaLimite(
              targetOffsetX.value,
              -rightX * dx * k * panPeso,
              TARGET_PAN_LIMIT_X
            );
            // eslint-disable-next-line react-hooks/immutability
            targetOffsetZ.value = amortiguarCercaLimite(
              targetOffsetZ.value,
              -rightZ * dx * k * panPeso,
              TARGET_PAN_LIMIT_Z
            );
            // eslint-disable-next-line react-hooks/immutability
            targetOffsetY.value = amortiguarCercaLimiteEntre(
              targetOffsetY.value,
              dy * k * panPeso,
              TARGET_PAN_LIMIT_Y_MIN,
              TARGET_PAN_LIMIT_Y_MAX
            );
          }
          panTouch.current = { x: touch.pageX, y: touch.pageY };
        },
        onPanResponderRelease: () => {
          pinchDistance.current = null;
          panTouch.current = null;
          const toque = toqueActual.current;
          toqueActual.current = null;
          if (toque != null && !toque.movido) {
            intentarToque(toque.x, toque.y).catch((error) =>
              console.warn('[POC3D] Error al detectar el toque:', error)
            );
          }
        },
        onPanResponderTerminate: () => {
          pinchDistance.current = null;
          panTouch.current = null;
          toqueActual.current = null;
        },
      }),
    [distancia, yawOffset, pitchOffset, targetOffsetX, targetOffsetY, targetOffsetZ, intentarToque]
  );

  return (
    <View style={styles.filamentView} {...panResponder.panHandlers}>
      <SceneCanvas model={modeloEstable} />
      {/* model.state === 'loaded': mientras el modelo se está (re)cargando no
          se monta nada que sostenga un buffer de textura (ver "FilamentBuffer
          has already been manually released" - el decodificado nativo puede
          seguir leyendo un buffer después de que el componente que lo pidió
          ya se desmontó si la carga se solapa con una recarga del modelo). */}
      {model.state === 'loaded' && cuadroActivoEntity != null && texturaUri != null && (
        <PanelNombreTextura entity={cuadroActivoEntity} uri={texturaUri} />
      )}
      {Object.keys(entidadesPorGrupo).length > 0 && (
        <ColoresPersonalizados
          entidadesPorGrupo={entidadesPorGrupo}
          colores={coloresMascota}
          defectoPorMaterial={defectoPorMaterial}
          gruposForzadosBlanco={gruposForzadosBlanco}
        />
      )}
      {/* Solo se monta (y por tanto se aplica algo) para un grupo si hay una
          textura guardada/elegida en esta sesión: si no hay nada guardado, el
          glb ya trae su textura por defecto y no hace falta tocar nada. */}
      {model.state === 'loaded' &&
        Object.entries(texturasMascota).map(([grupo, texturaId]) => {
          const entidades = entidadesPorGrupoTextura[grupo];
          if (entidades == null) return null;
          return <TexturaPersonalizada key={grupo} entidades={entidades} texturaId={texturaId} />;
        })}
      {/* key={tipo:piezaId}: cambiar de pieza (o de tipo) desmonta la
          instancia anterior (libera su asset/buffer) y monta una nueva, en
          vez de reutilizar una con un `source` distinto. */}
      {Object.entries(piezasMascota).map(([tipo, piezaId]) => {
        const slot = COINCIDE_GRUPO_JUGUETE.exec(tipo);
        const slotJuguete =
          slot != null
            ? (() => {
                const entidadSlotDestino = entidadPorSlotJuguete[Number(slot[1]) as SlotJuguete];
                const pieza = PIEZA_POR_ID[piezaId];
                return entidadSlotDestino != null && pieza != null
                  ? { entidadSlotDestino, escala: escalaJuguete(pieza), rotY: rotacionesMascota[tipo] ?? 0 }
                  : undefined;
              })()
            : undefined;
        return (
          <PiezaCatalogoActiva
            key={`${tipo}:${piezaId}`}
            tipo={tipo}
            piezaId={piezaId}
            onEntidadLista={asignarEntidadTipo}
            slotJuguete={slotJuguete}
          />
        );
      })}
    </View>
  );
}

// Aplica el PNG generado por pintarPanelNombre como baseColorMap del material
// Cuadro_panel. Es un componente propio (y no un <View>) porque useBuffer es
// un hook: solo puede llamarse montando/desmontando este componente según
// haya o no textura todavía, nunca condicionalmente dentro de otro hook.
function PanelNombreTextura({ entity, uri }: { entity: Entity; uri: string }) {
  const { renderableManager } = useFilamentContext();
  // El motor Filament (RenderableManager) solo se puede tocar desde su propio
  // hilo: changeMaterialTextureMap tiene que ir en un worklet (useWorkletEffect),
  // igual que TextureModifier en react-native-filament/src/react/EntitySelector.tsx.
  // Llamarlo desde un useEffect normal (hilo JS) aborta la app (visto en el
  // tombstone nativo: utils::TPanic<PreconditionPanic>::panic).
  // releaseOnUnmount vuelve a su valor por defecto (true): no liberamos a mano
  // justo después de aplicar la textura porque el decodificado en el motor
  // (ver RNFRenderableManagerImpl.cpp: createTextureFromBuffer/
  // startUpdateResourceLoading) puede seguir leyendo el buffer después de que
  // changeMaterialTextureMap vuelva; useBuffer lo libera él mismo cuando `uri`
  // cambia o el componente se desmonta, igual que hace el TextureModifier oficial.
  const buffer = useBuffer({ source: { uri } });
  useWorkletEffect(() => {
    'worklet';
    if (buffer == null) return;
    renderableManager.changeMaterialTextureMap(entity, MATERIAL_PANEL_CUADRO, buffer, 'sRGB');
  });
  return null;
}

// Acciones ya conectadas a su pantalla real. El resto (perfil, deposiciones,
// historial) cae al mensaje de texto por defecto hasta que se conecten.
// PetEvent vive en el stack raíz (RootStackParamList), no dentro de la pestaña
// Profile, así que navegar ahí no cambia de pestaña: al volver, se queda en
// POC 3D. "paseo" sí cambia de pestaña a propósito (Walk es una pestaña real).
// No hay un RootParamList global declarado (ver RootStackParamList), así que
// la navegación cruzada de pestañas/stack se tipa como `any`, igual que el resto del proyecto.
const NAVEGACION_POR_ACCION: Record<string, (navigation: any) => void> = {
  comida: (navigation) => navigation.navigate('PetEvent' as never, { type: 'feeding' } as never),
  medicina: (navigation) => navigation.navigate('PetEvent' as never, { type: 'medication' } as never),
  paseo: (navigation) => navigation.navigate('Walk' as never),
  historial: (navigation) => navigation.navigate('Cartilla' as never),
};

export function Scene3DPocScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<TabParamList, 'Scene3DPoc'>>();
  const insets = useSafeAreaInsets();
  // Dimensiones explícitas para el fondo de la Tienda (ver archivoFondo más
  // abajo): en Android, un <Image> con require() estático dentro de un árbol
  // con flex anidado puede salir a su tamaño NATURAL en vez de llenar
  // StyleSheet.absoluteFill, así que se le da width/height en píxeles.
  const { width: anchoVentana, height: altoVentana } = useWindowDimensions();
  const [ultimo, setUltimo] = useState('Toca un objeto');
  const {
    recordDroppingUseCase,
    gpsService,
    checkIntestinalHealthAlertUseCase,
    updatePetUseCase,
    recordWeightUseCase,
  } = useDependencies();
  const { activePet, pets, isLoading: cargandoPet, refreshPets, selectPet } = useActivePet();
  const [isDroppingVisible, setIsDroppingVisible] = useState(false);
  const [isSavingDropping, setIsSavingDropping] = useState(false);
  // Acción "peso" (doble toque en la báscula): mismo flujo que tenía el botón
  // "⚖️ Peso" que se quitó de la Cartilla (ver WeightFormModal/
  // recordWeightUseCase en ProfileScreen) — aquí vive en el POC 3D porque
  // ahora es la báscula, no un botón, quien lo dispara.
  const [isWeightVisible, setIsWeightVisible] = useState(false);
  const [isSavingWeight, setIsSavingWeight] = useState(false);
  const [isNameEditVisible, setIsNameEditVisible] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);
  // Hoja "Cambiar"/"Guardar" al tocar dos veces un juguete ya colocado (ver
  // accion === 'juguete' en manejarToqueEntidad); grupo es "juguete_1/2/3".
  const [jugueteSheet, setJugueteSheet] = useState<{ grupo: string; piezaId: string } | null>(null);

  // --- Modos "Colores" y "Texturas" (el antiguo "Cambiar" es ahora la Tienda) ---
  const [modo, setModo] = useState<'normal' | 'colores' | 'texturas'>('normal');
  const [grupoColorActivo, setGrupoColorActivo] = useState<string | null>(null);
  const [grupoTexturaActivo, setGrupoTexturaActivo] = useState<string | null>(null);
  const [coloresMascota, setColoresMascota] = useState<Record<string, string>>({});
  const [texturasMascota, setTexturasMascota] = useState<Record<string, string>>({});
  // Grupos marcados como elegidos EN ESTA SESION (ver GRUPOS_TEXTURA_SOLO_SESION):
  // se reinicia solo al volver a abrir la app, nunca se persiste.
  const [texturasElegidasEnSesion, setTexturasElegidasEnSesion] = useState<Record<string, true>>({});
  // tipo (cama, mueble...) -> id_pieza elegido, solo cuando es distinto de la
  // pieza original de la escena.
  const [piezasMascota, setPiezasMascota] = useState<Record<string, string>>({});
  // Solo para "juguete_1/2/3": ángulo de giro guardado (ver "Girar" en la
  // hoja del juguete / guardarRotacionJuguete); solo tiene entrada junto a
  // una entrada en piezasMascota (se reparten juntas, ver repartirPersonalizacion).
  const [rotacionesMascota, setRotacionesMascota] = useState<Record<string, number>>({});
  // Fondo de la Tienda elegido para esta mascota (ver sceneColorStorage:
  // almacén propio, no es "por grupo" como color/textura/pieza).
  const [fondoMascota, setFondoMascota] = useState<string>(FONDO_DEFECTO);
  // ids (con namespace) ya comprados en la Tienda: limita qué colores/
  // texturas se ofrecen aquí (ver Colores/Texturas más abajo).
  const [compradosMascota, setCompradosMascota] = useState<string[]>([]);
  // Lo que se está "probando" desde la Tienda (ver PruebaTienda): se lee
  // directo del param de navegación (no hace falta copiarlo a estado propio)
  // y se aplica por encima de lo guardado hasta Confirmar (se guarda y se
  // cobra si hace falta) o Deshacer (se descarta, no se guarda nada); ambos
  // lo limpian con navigation.setParams.
  const prueba: PruebaTienda | null = route.params?.prueba ?? null;

  // Solo tiene entradas para los grupos con una textura "color_propio" activa
  // (ver defectoHexPorTexturaActiva); el resto de grupos no se tocan aquí.
  // texturasMascota filtrado (ver GRUPOS_TEXTURA_SOLO_SESION): una textura
  // guardada de una sesión anterior no cuenta hasta que se elige de nuevo aquí mismo.
  const texturasMascotaVisibles = useMemo(() => {
    const resultado = { ...texturasMascota };
    for (const grupo of GRUPOS_TEXTURA_SOLO_SESION) {
      if (!texturasElegidasEnSesion[grupo]) delete resultado[grupo];
    }
    return resultado;
  }, [texturasMascota, texturasElegidasEnSesion]);

  const defectoHexPorGrupoColor = useMemo(
    () => defectoHexPorTexturaActiva(texturasMascotaVisibles),
    [texturasMascotaVisibles]
  );
  // coloresMascota + esos valores por defecto donde no hay colorElegido (o se
  // acaba de Restablecer): así ni la escena ni la vista previa del panel usan
  // el color propio del material cuando hay una textura "color_propio" o una
  // pieza de catálogo activas (cada pieza trae su propio color_defecto, hex,
  // en el catálogo).
  const coloresMascotaEfectivos = useMemo(() => {
    const resultado = { ...coloresMascota };
    for (const grupo in defectoHexPorGrupoColor) {
      const actual = resultado[grupo];
      if (actual == null || actual === RESTABLECER) resultado[grupo] = defectoHexPorGrupoColor[grupo];
    }
    for (const tipo in piezasMascota) {
      const pieza = PIEZA_POR_ID[piezasMascota[tipo]];
      if (pieza == null) continue;
      const grupo = GRUPO_COLOR_POR_TIPO[tipo];
      // pieza.color_defecto == null: piezas no teñibles sin color de app (ver
      // correas), no hay nada que usar como "efectivo" aquí.
      if (grupo == null || pieza.color_defecto == null) continue;
      const actual = resultado[grupo];
      if (actual == null || actual === RESTABLECER) resultado[grupo] = pieza.color_defecto;
    }
    return resultado;
  }, [coloresMascota, defectoHexPorGrupoColor, piezasMascota]);

  // Con una "prueba" activa (ver TiendaScreen -> "Probar"), se superpone a lo
  // ya guardado sin tocar el almacén hasta Confirmar/Deshacer.
  const coloresConPrueba = useMemo(() => {
    if (prueba?.tipoAplicacion !== 'color') return coloresMascotaEfectivos;
    return { ...coloresMascotaEfectivos, [prueba.grupo]: prueba.valor };
  }, [coloresMascotaEfectivos, prueba]);
  const texturasConPrueba = useMemo(() => {
    if (prueba?.tipoAplicacion !== 'textura') return texturasMascotaVisibles;
    return { ...texturasMascotaVisibles, [prueba.grupo]: prueba.valor };
  }, [texturasMascotaVisibles, prueba]);
  const piezasConPrueba = useMemo(() => {
    if (prueba?.tipoAplicacion !== 'pieza') return piezasMascota;
    const resultado = { ...piezasMascota };
    // glb:null = pieza original de la escena: no es una "sustitución", así
    // que se quita cualquier override en vez de guardar un id sin glb.
    if (PIEZA_POR_ID[prueba.valor]?.glb != null) resultado[prueba.grupo] = prueba.valor;
    else delete resultado[prueba.grupo];
    return resultado;
  }, [piezasMascota, prueba]);
  const fondoConPrueba = useMemo(() => {
    if (prueba?.tipoAplicacion !== 'fondo') return fondoMascota;
    return prueba.valor;
  }, [fondoMascota, prueba]);
  // null para "gris" (o cualquier id no reconocido): se pinta un color liso
  // en vez de una imagen (ver el fondo del área de la escena, más abajo).
  const archivoFondo = useMemo(() => archivoPorFondoId(fondoConPrueba), [fondoConPrueba]);

  // color, textura y pieza viven en el mismo almacén ({color, texturaId,
  // piezaId} por grupo: ver sceneColorStorage), pero se reparten en mapas
  // distintos en el estado porque cada uno alimenta un componente de
  // aplicación distinto (ColoresPersonalizados / TexturaPersonalizada /
  // PiezaCatalogoActiva). Una pieza solo cuenta como "activa" si de verdad
  // sustituye a la original (tiene su propio glb); así una Tienda que guarde
  // explícitamente la pieza "de serie" no hace que se oculte el nodo original.
  const repartirPersonalizacion = (grupos: Record<string, PersonalizacionGrupo>) => {
    const colores: Record<string, string> = {};
    const texturas: Record<string, string> = {};
    const piezas: Record<string, string> = {};
    const rotaciones: Record<string, number> = {};
    for (const grupo in grupos) {
      if (grupos[grupo].color != null) colores[grupo] = grupos[grupo].color as string;
      if (grupos[grupo].texturaId != null) texturas[grupo] = grupos[grupo].texturaId as string;
      const piezaId = grupos[grupo].piezaId;
      if (piezaId != null && PIEZA_POR_ID[piezaId]?.glb != null) {
        piezas[grupo] = piezaId;
        // Dato antiguo sin rotY (anterior a "Girar") = 0, misma pieza con su
        // orientación por defecto.
        rotaciones[grupo] = grupos[grupo].rotY ?? 0;
      }
    }
    setColoresMascota(colores);
    setTexturasMascota(texturas);
    setPiezasMascota(piezas);
    setRotacionesMascota(rotaciones);
  };

  // Se recarga en cada enfoque (no solo al montar) para que, al volver de la
  // Tienda (apilada por encima, sin desmontar esta pantalla), se vean ya las
  // compras/equipamientos hechos allí.
  useFocusEffect(
    useCallback(() => {
      const petId = activePet?.id;
      if (petId == null) {
        repartirPersonalizacion({});
        setCompradosMascota([]);
        setFondoMascota(FONDO_DEFECTO);
        return;
      }
      obtenerPersonalizacionMascota(petId)
        .then(repartirPersonalizacion)
        .catch((error) => console.warn('[POC3D] No se pudo cargar la personalización guardada:', error));
      obtenerEstadoTienda(petId)
        .then((estado) => setCompradosMascota(estado.comprados))
        .catch((error) => console.warn('[POC3D] No se pudo cargar el estado de la tienda:', error));
      obtenerFondoMascota(petId)
        .then(setFondoMascota)
        .catch((error) => console.warn('[POC3D] No se pudo cargar el fondo guardado:', error));
    }, [activePet?.id])
  );

  // Vista previa del color (panel de Colores): Cama/Mueble/Alfombra/Plato se
  // ven blancos por defecto (ver ASPECTO_ORIGINAL_POR_GRUPO_EFECTIVO).
  const aspectoOriginalPorGrupo = ASPECTO_ORIGINAL_POR_GRUPO_EFECTIVO;

  // Sale de Colores/Texturas y cierra cualquier panel abierto: al dejar de
  // editar (botón otra vez, 10s sin tocar nada, o salir de la pantalla) no se
  // queda pegado en el modo, hay que volver a pulsar el botón para seguir editando.
  const salirModoEdicion = useCallback(() => {
    setModo('normal');
    setGrupoColorActivo(null);
    setGrupoTexturaActivo(null);
  }, []);

  const alternarModo = (nuevo: 'colores' | 'texturas') => {
    if (modo === nuevo) {
      salirModoEdicion();
      return;
    }
    setModo(nuevo);
    setGrupoColorActivo(null);
    setGrupoTexturaActivo(null);
  };

  // 10s sin ninguna interacción (cambiar de panel, elegir color/textura,
  // restablecer...) y se sale solo del modo de edición. Cualquier cambio en
  // estas dependencias reinicia la cuenta; si el modo ya es "normal" no hay
  // temporizador que armar.
  useEffect(() => {
    if (modo === 'normal') return;
    const temporizador = setTimeout(salirModoEdicion, 10_000);
    return () => clearTimeout(temporizador);
  }, [modo, grupoColorActivo, grupoTexturaActivo, coloresMascota, texturasMascota, salirModoEdicion]);

  // Al salir de la pantalla (otra pestaña, o la Tienda apilada por encima)
  // sin haber pulsado el botón de nuevo, también se sale del modo de edición;
  // si no, al volver a POC 3D se seguía en Colores/Texturas sin ningún aviso visible.
  useFocusEffect(
    useCallback(() => {
      return () => salirModoEdicion();
    }, [salirModoEdicion])
  );

  const onSeleccionEspecial = useCallback(
    (id: string | null, nombreNodo: string) => {
      if (modo === 'colores') {
        if (id == null) {
          setUltimo(`${nombreNodo} no se puede personalizar`);
          return;
        }
        setGrupoColorActivo(id);
      } else if (modo === 'texturas') {
        if (id == null) {
          setUltimo(`${nombreNodo} no tiene texturas`);
          return;
        }
        setGrupoTexturaActivo(id);
      }
    },
    [modo]
  );

  const elegirColor = async (hex: string) => {
    if (activePet == null || grupoColorActivo == null) return;
    try {
      const actualizado = await guardarColorMascota(activePet.id, grupoColorActivo, hex);
      repartirPersonalizacion(actualizado);
    } catch (error) {
      console.error('Error al guardar el color personalizado:', error);
      Alert.alert('No se pudo guardar', 'Ocurrió un problema al guardar el color.');
    }
  };

  const restablecerColor = async () => {
    if (activePet == null || grupoColorActivo == null) return;
    const grupo = grupoColorActivo;
    // Solo en memoria para repintar ya (ver RESTABLECER): no hace falta
    // guardar nada porque el glb ya trae el color por defecto de cada material.
    setColoresMascota((prev) => ({ ...prev, [grupo]: RESTABLECER }));
    try {
      await borrarColorMascota(activePet.id, grupo);
    } catch (error) {
      console.error('Error al restablecer el color personalizado:', error);
    }
  };

  const elegirTextura = async (texturaId: string) => {
    if (activePet == null || grupoTexturaActivo == null) return;
    const grupo = grupoTexturaActivo;
    try {
      const actualizado = await guardarTexturaMascota(activePet.id, grupo, texturaId);
      repartirPersonalizacion(actualizado);
      setTexturasElegidasEnSesion((prev) => ({ ...prev, [grupo]: true }));
    } catch (error) {
      console.error('Error al guardar la textura personalizada:', error);
      Alert.alert('No se pudo guardar', 'Ocurrió un problema al guardar la textura.');
    }
  };

  const restablecerTextura = async () => {
    if (activePet == null || grupoTexturaActivo == null) return;
    const grupo = grupoTexturaActivo;
    const defecto = catalogoTexturas.grupos[grupo]?.textura_defecto;
    if (defecto == null) return;
    // Repinta ya con el id real de la textura por defecto; no hace falta
    // guardar nada porque el glb ya trae esa textura de fábrica.
    setTexturasMascota((prev) => ({ ...prev, [grupo]: defecto }));
    setTexturasElegidasEnSesion((prev) => ({ ...prev, [grupo]: true }));
    try {
      await borrarTexturaMascota(activePet.id, grupo);
    } catch (error) {
      console.error('Error al restablecer la textura personalizada:', error);
    }
  };

  // Confirma lo que se está probando (ver PruebaTienda): cobra los puntos si
  // hacía falta (comprarItemTienda no cobra dos veces si ya estaba comprado)
  // y guarda la elección en el almacén de personalización de siempre.
  const confirmarPrueba = async () => {
    if (activePet == null || prueba == null) return;
    const { itemId, precioPuntos, tipoAplicacion, grupo, valor } = prueba;
    try {
      if (precioPuntos > 0) {
        const estado = await comprarItemTienda(activePet.id, itemId, precioPuntos);
        setCompradosMascota(estado.comprados);
      }
      if (tipoAplicacion === 'fondo') {
        await guardarFondoMascota(activePet.id, valor);
        setFondoMascota(valor);
      } else {
        const actualizado =
          tipoAplicacion === 'color'
            ? await guardarColorMascota(activePet.id, grupo, valor)
            : tipoAplicacion === 'textura'
              ? await guardarTexturaMascota(activePet.id, grupo, valor)
              : await guardarPiezaMascota(activePet.id, grupo, valor);
        repartirPersonalizacion(actualizado);
        if (tipoAplicacion === 'textura') setTexturasElegidasEnSesion((prev) => ({ ...prev, [grupo]: true }));
      }
      navigation.setParams({ prueba: undefined } as never);
    } catch (error) {
      console.error('Error al confirmar la prueba de la tienda:', error);
      Alert.alert('No se pudo confirmar', error instanceof Error ? error.message : 'Ocurrió un problema.');
    }
  };

  const deshacerPrueba = () => navigation.setParams({ prueba: undefined } as never);

  // Cambio de mascota: +1 = siguiente, -1 = anterior, en el orden de `pets`;
  // en el primer/último no hace nada (sin bucle). selectPet lanza si hay un
  // paseo en curso (no se puede cambiar de mascota activa a medias de un
  // paseo): se avisa con un Alert y no se cambia nada.
  const cambiarMascota = useCallback(
    (direccion: 1 | -1) => {
      if (activePet == null) return;
      const indiceActual = pets.findIndex((p) => p.id === activePet.id);
      if (indiceActual === -1) return;
      const indiceNuevo = indiceActual + direccion;
      if (indiceNuevo < 0 || indiceNuevo >= pets.length) return;
      selectPet(pets[indiceNuevo]).catch((error) => {
        Alert.alert('No se pudo cambiar de mascota', error instanceof Error ? error.message : 'Ocurrió un problema.');
      });
    },
    [pets, activePet, selectPet]
  );

  // Toque simple (sin apenas desplazamiento) sobre el selector: pasa a la
  // SIGUIENTE mascota, con bucle (de la última vuelve a la primera) — a
  // diferencia de cambiarMascota (swipe, sin bucle): un toque no tiene forma
  // de indicar dirección, así que solo avanza, y con bucle para que siga
  // siendo útil al llegar a la última.
  const siguienteMascotaCiclo = useCallback(() => {
    if (activePet == null || pets.length === 0) return;
    const indiceActual = pets.findIndex((p) => p.id === activePet.id);
    if (indiceActual === -1) return;
    const indiceNuevo = (indiceActual + 1) % pets.length;
    selectPet(pets[indiceNuevo]).catch((error) => {
      Alert.alert('No se pudo cambiar de mascota', error instanceof Error ? error.message : 'Ocurrió un problema.');
    });
  }, [pets, activePet, selectPet]);

  // Cambio de mascota en el selector con el nombre en la parte inferior (ver
  // styles.selectorMascotas más abajo), acotado a esa píldora, no a toda la
  // pantalla: antes vivía en el panResponder de la escena 3D entera
  // (Scene3DPocContent) y, al competir con el paneo de la cámara, cambiaba de
  // mascota por error con mucha facilidad.
  // Dos gestos posibles al soltar: swipe horizontal rápido (igual que
  // siempre, UMBRAL_SWIPE_PX/DURACION_SWIPE_MS) O un toque simple (apenas
  // movimiento, ver UMBRAL_TOQUE_PX) que avanza a la siguiente con bucle —
  // la píldora es pequeña y en el dispositivo cuesta llegar a los 80px de
  // swipe sin salirse, así que un toque tiene que bastar también.
  const horaToqueMascota = useRef(0);
  // Date.now() aislado en su propio useCallback: el linter trata el cuerpo de
  // un useMemo como una computación pura y prohíbe ahí llamar a una función
  // impura conocida (Date.now, Math.random...), igual que `ahora` en
  // Scene3DPocContent.
  const ahoraMascota = useCallback(() => Date.now(), []);
  const panResponderMascota = useMemo(
    () =>
      // Los refs (horaToqueMascota) solo se leen/escriben en gestos, nunca
      // durante el render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          horaToqueMascota.current = ahoraMascota();
        },
        onPanResponderRelease: (_e, gestureState) => {
          // prueba != null: con una "prueba" de la Tienda activa no tiene
          // sentido cambiar de mascota a mitad de una prueba sin confirmar/deshacer.
          if (prueba != null) return;
          const esSwipe =
            Math.abs(gestureState.dx) >= UMBRAL_SWIPE_PX &&
            Math.abs(gestureState.dx) > 2 * Math.abs(gestureState.dy) &&
            ahoraMascota() - horaToqueMascota.current < DURACION_SWIPE_MS;
          if (esSwipe) {
            cambiarMascota(gestureState.dx < 0 ? 1 : -1);
          } else if (Math.abs(gestureState.dx) < UMBRAL_TOQUE_PX && Math.abs(gestureState.dy) < UMBRAL_TOQUE_PX) {
            siguienteMascotaCiclo();
          }
        },
      }),
    [cambiarMascota, siguienteMascotaCiclo, prueba, ahoraMascota]
  );

  const irATienda = () => {
    salirModoEdicion();
    (navigation as any).navigate('Tienda');
  };

  // "Cambiar" en la hoja de un juguete: abre la Tienda ya en Juguetes con
  // este slot preseleccionado (ver TiendaScreen: route.params.slotDestino).
  const cambiarJuguete = () => {
    if (jugueteSheet == null) return;
    const slot = Number(COINCIDE_GRUPO_JUGUETE.exec(jugueteSheet.grupo)?.[1]) as SlotJuguete;
    setJugueteSheet(null);
    salirModoEdicion();
    (navigation as any).navigate('Tienda', { categoriaInicial: 'juguete', slotDestino: slot });
  };

  // ⟲/⟳ en la hoja de un juguete: gira 45° alrededor del eje Y (ver
  // PiezaCatalogoActiva/slotJuguete) y guarda ya el ángulo resultante (no solo
  // al cerrar la hoja), para no perderlo si la app se cierra a medias. La
  // hoja se queda abierta a propósito, para poder girar varias veces seguidas.
  const girarJuguete = async (sentido: 1 | -1) => {
    if (activePet == null || jugueteSheet == null) return;
    const actual = rotacionesMascota[jugueteSheet.grupo] ?? 0;
    const nuevo = ((actual + sentido * 45) % 360 + 360) % 360;
    try {
      const actualizado = await guardarRotacionJuguete(activePet.id, jugueteSheet.grupo, nuevo);
      repartirPersonalizacion(actualizado);
    } catch (error) {
      console.error('Error al girar el juguete:', error);
      Alert.alert('No se pudo girar', error instanceof Error ? error.message : 'Ocurrió un problema.');
    }
  };

  // "Guardar" en la hoja de un juguete: vacía el slot (el juguete sigue
  // comprado, solo deja de estar colocado; no se reembolsa ni se pierde, ver
  // encargo de los 3 slots).
  const vaciarSlotJuguete = async () => {
    if (activePet == null || jugueteSheet == null) return;
    try {
      const actualizado = await borrarPiezaMascota(activePet.id, jugueteSheet.grupo);
      repartirPersonalizacion(actualizado);
    } catch (error) {
      console.error('Error al vaciar el slot del juguete:', error);
      Alert.alert('No se pudo guardar', 'Ocurrió un problema al vaciar el slot.');
    } finally {
      setJugueteSheet(null);
    }
  };

  // Mismo caso de uso que ProfileScreen.handleSaveDropping; aquí no hay listas
  // propias que refrescar (historial/gráficas), así que solo se guarda y se avisa.
  const handleSaveDropping = async (values: DroppingFormValues) => {
    if (!activePet) return;
    setIsSavingDropping(true);
    try {
      const location = await gpsService.getCurrentLocation().catch(() => null);
      await recordDroppingUseCase.execute({
        petId: activePet.id,
        latitude: location?.latitude,
        longitude: location?.longitude,
        consistency: values.consistency,
        color: values.colorHex,
        notes: values.placeLabel,
      });
      setIsDroppingVisible(false);
      Alert.alert('¡Registrado!', '💩 Deposición guardada con éxito.');
      checkIntestinalHealthAlertUseCase
        .execute(activePet.id, activePet.name)
        .catch((error) =>
          console.warn('No se pudo comprobar la alerta de salud intestinal:', error)
        );
    } catch (error) {
      console.error('Error al registrar la deposición:', error);
      Alert.alert('No se pudo registrar', 'Ocurrió un problema al guardar la deposición. Inténtalo de nuevo.');
    } finally {
      setIsSavingDropping(false);
    }
  };

  // Mismo caso de uso que ProfileScreen.handleSaveWeight (el botón "⚖️ Peso"
  // que se quitó de la Cartilla, ver CartillaScreen): se guarda el peso, y al
  // reabrir la Cartilla su propio useFocusEffect vuelve a leer
  // getPetWeightHistoryUseCase y ya aparece, sin ningún aviso cruzado entre
  // pantallas.
  const handleSaveWeight = async (values: WeightFormValues) => {
    if (!activePet) return;
    setIsSavingWeight(true);
    try {
      await recordWeightUseCase.execute({
        petId: activePet.id,
        weightKg: values.weightKg,
        notes: values.notes,
      });
      setIsWeightVisible(false);
      Alert.alert('¡Registrado!', '⚖️ Peso guardado con éxito.');
    } catch (error) {
      console.error('Error al registrar el peso:', error);
      Alert.alert(
        'No se pudo registrar',
        error instanceof Error ? error.message : 'Ocurrió un problema al guardar el peso. Inténtalo de nuevo.',
      );
    } finally {
      setIsSavingWeight(false);
    }
  };

  // Reutiliza el nombre de la mascota (editarlo aquí cambia Pet.name, igual que
  // en SettingsScreen) y añade solo colorNombre; hay que repetir el resto de
  // campos porque UpdatePetUseCase reconstruye el Pet entero desde el DTO.
  const handleSaveName = async (values: PetNameFormValues) => {
    if (!activePet) return;
    setIsSavingName(true);
    try {
      await updatePetUseCase.execute({
        id: activePet.id,
        userId: activePet.userId,
        name: values.name,
        breed: activePet.breed,
        age: activePet.age,
        avatarUri: activePet.avatarUri,
        species: activePet.species,
        gender: activePet.gender,
        goesOnWalks: activePet.goesOnWalks,
        colorNombre: values.colorNombre,
      });
      await refreshPets();
      setIsNameEditVisible(false);
    } catch (error) {
      console.error('Error al actualizar el nombre de la mascota:', error);
      Alert.alert('No se pudo guardar', 'Ocurrió un problema al actualizar el nombre. Inténtalo de nuevo.');
    } finally {
      setIsSavingName(false);
    }
  };

  const onAccion = (nombre: string, accion: string | undefined, confirmado: boolean) => {
    if (!confirmado) {
      setUltimo(accion ? `Toca de nuevo: ${nombre} → ${accion}` : `${nombre} (decorativo)`);
      return;
    }
    if (accion === 'deposiciones') {
      setIsDroppingVisible(true);
      return;
    }
    if (accion === 'peso') {
      setIsWeightVisible(true);
      return;
    }
    if (accion === 'nombre') {
      setIsNameEditVisible(true);
      return;
    }
    if (accion === 'juguete') {
      // `nombre` es el piezaId (ver detección en manejarToqueEntidad): busca
      // en qué slot ("juguete_1/2/3") está puesto de verdad ahora mismo.
      const grupo = Object.entries(piezasMascota).find(([, id]) => id === nombre)?.[0];
      if (grupo != null) setJugueteSheet({ grupo, piezaId: nombre });
      return;
    }
    const navegar = accion ? NAVEGACION_POR_ACCION[accion] : undefined;
    if (navegar) {
      navegar(navigation);
      return;
    }
    setUltimo(accion ? `${nombre} → ${accion}` : `${nombre} (decorativo)`);
  };

  // Colores: solo los gratis + los ya comprados (ver catalogoColores), más
  // Restablecer (siempre disponible, aparte, como botón propio).
  const paletaColores = useMemo(
    () =>
      catalogoColores.colores
        .filter((c) => c.gratis || compradosMascota.includes(idColor(c.id)))
        .map((c) => c.hex),
    [compradosMascota]
  );

  return (
    <View style={styles.container}>
      {/* Fondo de la Tienda a pantalla completa, detrás de TODO (cabecera
          incluida: empieza en y=0, bajo la barra de estado). Dimensiones
          explícitas (no solo StyleSheet.absoluteFill): en Android un <Image>
          con require() estático, dentro de este árbol con flex anidado
          (container > areaEscena > FilamentScene > Scene3DPocContent), puede
          salir a su tamaño natural en vez de llenar el 100% del padre. */}
      {archivoFondo != null ? (
        <Image
          source={archivoFondo}
          resizeMode="cover"
          style={{ position: 'absolute', top: 0, left: 0, width: anchoVentana, height: altoVentana }}
        />
      ) : (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: anchoVentana,
            height: altoVentana,
            backgroundColor: COLOR_FONDO_GRIS,
          }}
        />
      )}
      {/* Encabezado fijo, igual al de ProfileScreen (icono + "PetTracker") */}
      <View style={[styles.header, styles.pildora, { paddingTop: insets.top + 10 }]}>
        <Ionicons name="paw" size={20} color="#5E6A3B" />
        <Text style={styles.headerTitle}>PetTracker</Text>
      </View>
      <Text style={[styles.label, styles.pildora]}>
        {modo === 'normal'
          ? '2 dedos: zoom · doble toque: acción'
          : 'Toca un objeto para seleccionarlo'}
      </Text>
      <View style={styles.modosFila}>
        <TouchableOpacity
          style={[styles.botonModo, modo === 'colores' && styles.botonModoActivo]}
          onPress={() => alternarModo('colores')}
        >
          <Text style={[styles.botonModoTexto, modo === 'colores' && styles.botonModoTextoActivo]}>🎨 Colores</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.botonModo, modo === 'texturas' && styles.botonModoActivo]}
          onPress={() => alternarModo('texturas')}
        >
          <Text style={[styles.botonModoTexto, modo === 'texturas' && styles.botonModoTextoActivo]}>
            🧱 Texturas
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.botonModo} onPress={irATienda}>
          <Text style={styles.botonModoTexto}>🛍️ Tienda</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.areaEscena}>
        <FilamentScene>
          <Scene3DPocContent
            onAccion={onAccion}
            nombreMascota={activePet?.name ?? ''}
            colorNombre={activePet?.colorNombre ?? COLOR_NOMBRE_DEFECTO}
            nombreListo={!cargandoPet && activePet != null}
            modo={modo}
            onSeleccionEspecial={onSeleccionEspecial}
            coloresMascota={coloresConPrueba}
            texturasMascota={texturasConPrueba}
            piezasMascota={piezasConPrueba}
            rotacionesMascota={rotacionesMascota}
            petId={activePet?.id ?? ''}
          />
        </FilamentScene>
        {pets.length > 1 && (
          <View
            style={[styles.selectorMascotas, styles.pildora]}
            hitSlop={{ top: 12, bottom: 12, left: 20, right: 20 }}
            {...panResponderMascota.panHandlers}
          >
            <View style={styles.puntosMascotas}>
              {pets.map((p) => (
                <View key={p.id} style={[styles.puntoMascota, p.id === activePet?.id && styles.puntoMascotaActivo]} />
              ))}
            </View>
            <Text style={styles.nombreMascotaSelector}>{activePet?.name ?? ''}</Text>
          </View>
        )}
        {prueba != null ? (
          <View style={styles.barraPrueba}>
            <Text style={styles.barraPruebaTexto}>Probando: pulsa Confirmar para quedártelo</Text>
            <View style={styles.barraPruebaBotones}>
              <TouchableOpacity style={styles.botonDeshacer} onPress={deshacerPrueba}>
                <Text style={styles.botonDeshacerTexto}>Deshacer</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.botonConfirmar} onPress={confirmarPrueba}>
                <Text style={styles.botonConfirmarTexto}>
                  {prueba.precioPuntos > 0 ? `Confirmar (${prueba.precioPuntos} pts)` : 'Confirmar'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <Text style={[styles.accion, styles.pildora]}>{ultimo}</Text>
        )}
      </View>
      {grupoColorActivo != null &&
        (() => {
          const grupo = grupoColorActivo;
          const tipo = TIPO_POR_GRUPO[grupo];
          // coloresMascotaEfectivos ya resuelve el blanco por defecto de una
          // textura "color_propio" activa (ver defectoHexPorGrupoColor); si no
          // aplica, cae en el aspecto original de siempre (multiplicativos sin
          // baseColorFactor propio, o directamente ASPECTO_ORIGINAL_POR_GRUPO).
          const guardado = coloresMascotaEfectivos[grupo];
          const colorActual =
            guardado != null && guardado !== RESTABLECER ? guardado : aspectoOriginalPorGrupo[grupo] ?? '#FFFFFF';
          const texturaColorPropioActiva = defectoHexPorGrupoColor[grupo] != null;
          return (
            <View style={styles.panelInferior}>
              <View style={styles.panelCabecera}>
                <Text style={styles.panelTitulo}>Color de {grupo}</Text>
                <TouchableOpacity onPress={() => setGrupoColorActivo(null)}>
                  <Ionicons name="close" size={22} color="#333" />
                </TouchableOpacity>
              </View>
              <View style={styles.colorActualFila}>
                <View style={[styles.swatch, styles.swatchActual, { backgroundColor: colorActual }]} />
                <Text style={[styles.colorActualTexto, styles.colorActualTextoFlex]}>Color actual</Text>
                <TouchableOpacity style={styles.botonRestablecer} onPress={restablecerColor}>
                  <Ionicons name="refresh" size={16} color="#5E6A3B" />
                  <Text style={styles.botonRestablecerTexto}>Restablecer</Text>
                </TouchableOpacity>
              </View>
              {tipo === 'multiplicativo' && (
                <Text style={styles.avisoMultiplicativo}>Este objeto tiñe su color original</Text>
              )}
              {texturaColorPropioActiva && (
                <Text style={styles.avisoMultiplicativo}>
                  Esta textura tiene color propio: el color actúa como filtro. Blanco muestra la original.
                </Text>
              )}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.paletaFila}>
                {paletaColores.map((hex) => (
                  <TouchableOpacity
                    key={hex}
                    style={[styles.swatch, { backgroundColor: hex }, colorActual === hex && styles.swatchSeleccionado]}
                    onPress={() => elegirColor(hex)}
                  />
                ))}
              </ScrollView>
            </View>
          );
        })()}
      {grupoTexturaActivo != null &&
        (() => {
          const grupo = grupoTexturaActivo;
          const defecto = catalogoTexturas.grupos[grupo]?.textura_defecto;
          const actualId = texturasMascotaVisibles[grupo] ?? defecto;
          // Simplificación (ver Tienda): solo "liso", la textura por defecto
          // del grupo y las ya compradas para ese grupo.
          const opciones = catalogoTexturas.texturas.filter(
            (t) =>
              t.en_app &&
              t.grupos.includes(grupo) &&
              (t.id === 'liso' || t.id === defecto || estaDesbloqueado(t.precio_puntos, idTextura(t.id), compradosMascota))
          );
          return (
            <View style={styles.panelInferior}>
              <View style={styles.panelCabecera}>
                <Text style={styles.panelTitulo}>Textura de {grupo}</Text>
                <TouchableOpacity onPress={() => setGrupoTexturaActivo(null)}>
                  <Ionicons name="close" size={22} color="#333" />
                </TouchableOpacity>
              </View>
              <View style={styles.colorActualFila}>
                <Text style={[styles.colorActualTexto, styles.colorActualTextoFlex]}>
                  Actual: {opciones.find((t) => t.id === actualId)?.nombre ?? actualId}
                </Text>
                <TouchableOpacity style={styles.botonRestablecer} onPress={restablecerTextura}>
                  <Ionicons name="refresh" size={16} color="#5E6A3B" />
                  <Text style={styles.botonRestablecerTexto}>Restablecer</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.texturasFila}>
                {opciones.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={styles.texturaOpcion}
                    onPress={() => elegirTextura(t.id)}
                  >
                    <Image
                      source={miniaturaDe(t.miniatura)}
                      style={[styles.miniaturaTextura, actualId === t.id && styles.miniaturaTexturaSeleccionada]}
                    />
                    <Text style={styles.nombreTextura}>{t.nombre}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          );
        })()}
      {jugueteSheet != null && (
        <View style={styles.panelInferior}>
          <View style={styles.panelCabecera}>
            <Text style={styles.panelTitulo}>{PIEZA_POR_ID[jugueteSheet.piezaId]?.nombre ?? 'Juguete'}</Text>
            <TouchableOpacity onPress={() => setJugueteSheet(null)}>
              <Ionicons name="close" size={22} color="#333" />
            </TouchableOpacity>
          </View>
          <View style={styles.filaGirar}>
            <Text style={styles.girarEtiqueta}>Girar</Text>
            <TouchableOpacity style={styles.botonGirar} onPress={() => girarJuguete(-1)}>
              <Text style={styles.botonGirarTexto}>⟲</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.botonGirar} onPress={() => girarJuguete(1)}>
              <Text style={styles.botonGirarTexto}>⟳</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.barraPruebaBotones}>
            <TouchableOpacity style={styles.botonDeshacer} onPress={vaciarSlotJuguete}>
              <Text style={styles.botonDeshacerTexto}>Guardar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.botonConfirmar} onPress={cambiarJuguete}>
              <Text style={styles.botonConfirmarTexto}>Cambiar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      <DroppingFormModal
        visible={isDroppingVisible}
        isSubmitting={isSavingDropping}
        showPlaceField
        onClose={() => setIsDroppingVisible(false)}
        onSubmit={handleSaveDropping}
      />
      <WeightFormModal
        visible={isWeightVisible}
        isSubmitting={isSavingWeight}
        onClose={() => setIsWeightVisible(false)}
        onSubmit={handleSaveWeight}
      />
      <PetNameFormModal
        visible={isNameEditVisible}
        initialName={activePet?.name ?? ''}
        initialColor={activePet?.colorNombre ?? COLOR_NOMBRE_DEFECTO}
        isSubmitting={isSavingName}
        onClose={() => setIsNameEditVisible(false)}
        onSubmit={handleSaveName}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // 'transparent' a propósito: el fondo de la Tienda (Image/View absoluto,
  // ver más arriba) ya pinta detrás de todo; un color opaco aquí lo taparía.
  container: { flex: 1, backgroundColor: 'transparent' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 6 },
  // Píldora semitransparente: con el fondo de la Tienda detrás (foto o
  // color), un texto suelto sin esto puede quedar ilegible. alignSelf:
  // 'center' para que abrace el contenido (si no, un Text hereda el ancho
  // completo de `container` y la "píldora" sale como barra de lado a lado).
  pildora: {
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#333' },
  label: { color: '#333', textAlign: 'center' },
  accion: { color: '#5E6A3B', fontWeight: '600', textAlign: 'center', fontSize: 16 },
  // FilamentScene (sin View propio) + selector de mascota + barra de
  // acción/prueba; el fondo de la Tienda ya no va aquí (ver la raíz de
  // `container`, más arriba): este recuadro interno no siempre ocupa el 100%
  // del alto disponible en Android, así que el fondo tiene que ir más fuera.
  areaEscena: { flex: 1 },
  filamentView: { flex: 1 },
  modosFila: { flexDirection: 'row', justifyContent: 'center', gap: 10, paddingBottom: 8 },
  selectorMascotas: { alignItems: 'center', paddingTop: 4 },
  puntosMascotas: { flexDirection: 'row', gap: 6 },
  puntoMascota: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#C9C9C9' },
  puntoMascotaActivo: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#5E6A3B' },
  nombreMascotaSelector: { marginTop: 3, fontSize: 12, fontWeight: '600', color: '#777' },
  botonModo: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ccc',
  },
  botonModoActivo: { backgroundColor: '#5E6A3B', borderColor: '#5E6A3B' },
  botonModoTexto: { color: '#333', fontWeight: '600' },
  botonModoTextoActivo: { color: '#fff' },
  panelInferior: {
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderColor: '#ddd',
    padding: 16,
  },
  panelCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  panelTitulo: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  // Dentro de un ScrollView horizontal (ver "Colores" más arriba): la paleta
  // crece con cada color comprado en la Tienda y puede no entrar en una sola
  // pantalla.
  paletaFila: { flexDirection: 'row', gap: 14 },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchSeleccionado: { borderColor: '#333' },
  colorActualFila: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  swatchActual: { borderColor: '#999' },
  colorActualTexto: { color: '#666', fontSize: 13 },
  colorActualTextoFlex: { flex: 1 },
  avisoMultiplicativo: { color: '#8B4A2B', fontSize: 13, marginBottom: 10 },
  // Junto a "Color actual" (ver colorActualFila), ya no debajo de la paleta:
  // gana una línea entera para la vista de la escena 3D.
  botonRestablecer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#f0f0f0',
  },
  botonRestablecerTexto: { color: '#5E6A3B', fontWeight: '600', fontSize: 13 },
  texturasFila: { flexDirection: 'row', gap: 16 },
  texturaOpcion: { alignItems: 'center', gap: 4 },
  miniaturaTextura: {
    width: 56,
    height: 56,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  miniaturaTexturaSeleccionada: { borderColor: '#5E6A3B' },
  nombreTextura: { fontSize: 12, color: '#333' },
  barraPrueba: {
    backgroundColor: '#FFF8E1',
    borderTopWidth: 1,
    borderColor: '#E6D28A',
    padding: 12,
    gap: 8,
  },
  barraPruebaTexto: { textAlign: 'center', color: '#5E6A3B', fontWeight: '600' },
  // "Girar" en la hoja de un juguete (ver girarJuguete): etiqueta + ⟲/⟳.
  filaGirar: { flexDirection: 'row', alignItems: 'center', gap: 14, justifyContent: 'center', marginBottom: 12 },
  girarEtiqueta: { color: '#666', fontSize: 13 },
  botonGirar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonGirarTexto: { fontSize: 20, color: '#5E6A3B' },
  barraPruebaBotones: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  botonDeshacer: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
  },
  botonDeshacerTexto: { color: '#8B4A2B', fontWeight: '600' },
  botonConfirmar: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#5E6A3B',
  },
  botonConfirmarTexto: { color: '#fff', fontWeight: '600' },
});
