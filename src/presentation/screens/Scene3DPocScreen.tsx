import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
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
  Skybox,
  useBuffer,
  useFilamentContext,
  useModel,
  useWorkletEffect,
} from 'react-native-filament';
import { DroppingFormModal, DroppingFormValues } from '../components/DroppingFormModal';
import { PetNameFormModal, PetNameFormValues } from '../components/PetNameFormModal';
import { useDependencies } from '../context/DependencyContext';
import { useActivePet } from '../context/ActivePetContext';
import { pintarPanelNombre } from '../utils/petNamePanelTexture';
import {
  borrarColorMascota,
  borrarTexturaMascota,
  guardarColorMascota,
  guardarTexturaMascota,
  obtenerPersonalizacionMascota,
  PersonalizacionGrupo,
} from '../utils/sceneColorStorage';

// Escena exportada desde Blender (ver escena-perro.json para nodos, acciones y medidas)
// Metro necesita un require() estático para resolver y empaquetar el asset.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sceneAsset = require('../../../assets/3d/escena-perro.glb');
const sceneSpec = require('../../../assets/3d/escena-perro.json') as {
  objetos: {
    nodo: string;
    accion: string | null;
    zona_toque: boolean;
    editable?: 'color' | 'color_marco';
    grupo_color?: string;
    cambiable?: string;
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
  };
};

// nombre de nodo -> acción ("Cama" -> "perfil", ...). Los Hit_* también apuntan a su acción.
const ACCION_POR_NODO: Record<string, string> = Object.fromEntries(
  sceneSpec.objetos.filter((o) => o.accion).map((o) => [o.nodo, o.accion as string])
);
const NODOS_HIT = sceneSpec.objetos.filter((o) => o.zona_toque).map((o) => o.nodo);

// --- Modo "Personalizar" (colores) ---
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
// La paleta sugerida del JSON no trae ningún negro/casi-negro; se añade uno
// aquí (no se toca el JSON porque viene de la exportación de Blender).
const PALETA_COLORES_OBJETOS: string[] = [...sceneSpec.personalizacion.colores.paleta_sugerida, '#1A1A1A'];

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
// BUG anterior: "Restablecer" ponía blanco en TODOS los nodos que no fueran
// "tenibles"; eso es correcto en los "multiplicativos" (Botiquin/Arenero/
// Correa/Cartilla no traen baseColorFactor propio, su valor por defecto en
// glTF ES blanco [1,1,1,1]), pero Cuadro_marco ("plano") sí trae uno propio
// ([0.36, 0.24, 0.14, 1], marco marrón, comprobado leyendo el chunk JSON del
// propio .glb) y Restablecer lo dejaba en blanco en vez de en su color real.
// Los "tenibles" vienen del JSON (materiales_tenibles.color_defecto_lineal);
// Cuadro_marco no tiene ese campo en el JSON (solo lo traen los tenibles), así
// que su valor se deja aquí tal cual se exportó; si se vuelve a exportar el
// .glb con otro marco por defecto, hay que actualizar este número a mano.
const MATERIALES_TENIBLES = sceneSpec.personalizacion.colores.materiales_tenibles;
const DEFECTO_LINEAL_POR_MATERIAL: Record<string, [number, number, number, number]> = {
  ...Object.fromEntries(Object.entries(MATERIALES_TENIBLES).map(([mat, info]) => [mat, info.color_defecto_lineal])),
  Cuadro_marco: [0.36, 0.24, 0.14, 1],
};
// Blanco [1,1,1,1]: valor por defecto de glTF para un material sin
// baseColorFactor propio (los "multiplicativos" de esta escena).
const DEFECTO_LINEAL_BLANCO: [number, number, number, number] = [1, 1, 1, 1];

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

// --- Modo "Texturas" ---
// Catálogo de texturas "neutras" (ver assets/3d/texturas/catalogo.json): el
// color (baseColorFactor) tiñe la textura, así que cambiar una no toca la
// otra. Alcance inicial: solo paredes y suelo de la habitación.
const catalogoTexturas = require('../../../assets/3d/texturas/catalogo.json') as {
  grupos: Record<string, { materiales: string[]; textura_defecto: string }>;
  texturas: {
    id: string;
    nombre: string;
    archivo: string;
    grupos: string[];
    precio_puntos: number; // se lee pero no se aplica todavía (todo gratis); queda listo para la tienda
  }[];
};
// Metro necesita un require() estático por archivo; no se puede construir la
// ruta dinámicamente a partir del JSON. Si se añade una textura nueva al
// catálogo, su archivo también hay que añadirlo aquí.
const ARCHIVO_TEXTURA: Record<string, number> = {
  'liso.png': require('../../../assets/3d/texturas/liso.png'),
  'papel.jpg': require('../../../assets/3d/texturas/papel.jpg'),
};
const ARCHIVO_POR_TEXTURA_ID: Record<string, number> = Object.fromEntries(
  catalogoTexturas.texturas.map((t) => [t.id, ARCHIVO_TEXTURA[t.archivo]])
);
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

// --- Modo "Cambiar" (accesorios, solo estructura por ahora) ---
// Nodo con extras.cambiable -> slot de catálogo ("cama", "mueble", "alfombra").
const SLOT_CAMBIAR_POR_NODO: Record<string, string> = Object.fromEntries(
  sceneSpec.objetos.filter((o) => o.cambiable).map((o) => [o.nodo, o.cambiable as string])
);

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
    <FilamentView style={styles.filamentView}>
      {/* Fondo gris claro de estudio (estilo opción 4) */}
      <Skybox colorInHex="#E6E6E6" />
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
const SWAY_YAW = 0.05; // ±~3° de balanceo automático
const SWAY_PITCH = 0.02; // ±~1° de balanceo vertical
const DIST_INICIAL = 2.6; // metros
const DIST_MIN = 1.0; // zoom máximo (de cerca, bien)
const DIST_MAX = 3.0; // zoom mínimo (de lejos no hace falta tanto)
const FOCAL_MM = 28;
// Paneo con 1 dedo: acotado para no perder el encuadre frontal (antes, con
// órbita libre, la cámara podía quedar boca abajo y tapar la correa), pero con
// margen suficiente para recolocar en pantalla algo que el zoom dejó al borde.
const PAN_YAW_LIMIT = 0.45; // rad, ±~26°
const PAN_PITCH_LIMIT = 0.22; // rad, ±~13°
const PAN_SPEED = 0.0025;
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
}: {
  entidadesPorGrupo: Record<string, { entity: Entity; soloMaterial?: string }[]>;
  colores: Record<string, string>;
}) {
  const { renderableManager } = useFilamentContext();
  useWorkletEffect(() => {
    'worklet';
    for (const grupo in colores) {
      const entidades = entidadesPorGrupo[grupo];
      if (entidades == null) continue;
      const valor = colores[grupo];
      // RESTABLECER: cada material vuelve a SU PROPIO color por defecto (no a
      // un único hex para todo el grupo, porque p.ej. Mueble_mat y
      // Mueble_mat2 traen defectos distintos), leído de
      // DEFECTO_LINEAL_POR_MATERIAL (blanco solo si ese material no tiene
      // color propio, p.ej. los "multiplicativos").
      const esRestablecer = valor === RESTABLECER;
      const factor = esRestablecer ? null : hexALinealFloat4(valor);
      for (const { entity, soloMaterial } of entidades) {
        const numPrimitivas = renderableManager.getPrimitiveCount(entity);
        for (let i = 0; i < numPrimitivas; i++) {
          const materialInstance = renderableManager.getMaterialInstanceAt(entity, i);
          if (soloMaterial != null && materialInstance.name !== soloMaterial) continue;
          if (esRestablecer) {
            const defecto = DEFECTO_LINEAL_POR_MATERIAL[materialInstance.name] ?? DEFECTO_LINEAL_BLANCO;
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
  const buffer = useBuffer({ source: ARCHIVO_POR_TEXTURA_ID[texturaId] });
  useWorkletEffect(() => {
    'worklet';
    if (buffer == null) return;
    for (const { entity, material } of entidades) {
      renderableManager.changeMaterialTextureMap(entity, material, buffer, 'sRGB');
    }
  });
  return null;
}

/**
 * POC temporal: escena 3D del perro cargada con react-native-filament.
 * Elimínese junto con la entrada de navegación temporal en App.tsx cuando la Fase 0 esté validada.
 *
 * - Cámara en vista frontal con balanceo automático suave. 1 dedo = paneo pequeño
 *   y acotado (no puede girar lo bastante para perder el encuadre frontal);
 *   2 dedos = zoom (pellizco), con límites. Pendiente: si en el futuro se añade
 *   deslizamiento entre mascotas con 1 dedo, decidir cómo convive con este paneo.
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
}: {
  onAccion: (nombre: string, accion: string | undefined, confirmado: boolean) => void;
  nombreMascota: string;
  colorNombre: string;
  // Evita pintar primero con el '' por defecto (mientras useActivePet carga)
  // y enseguida con el nombre real: solo se pinta cuando ya hay mascota cargada.
  nombreListo: boolean;
  // "normal": doble toque ejecuta la acción de siempre. "colores"/"texturas"/
  // "cambiar": un solo toque selecciona el objeto en vez de ejecutar nada.
  modo: 'normal' | 'colores' | 'texturas' | 'cambiar';
  onSeleccionEspecial: (id: string | null, nombreNodo: string) => void;
  coloresMascota: Record<string, string>;
  texturasMascota: Record<string, string>;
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
  const { scene, nameComponentManager, camera, view } = useFilamentContext();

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

  const ultimoToque = useRef<{ nombre: string; hora: number } | null>(null);
  const manejarToqueEntidad = useCallback(
    (nombre: string) => {
      // En Colores/Texturas/Cambiar, tocar un objeto siempre selecciona
      // (nunca ejecuta su acción normal, aunque la tenga, p.ej. la Correa).
      if (modo !== 'normal') {
        const id =
          modo === 'colores'
            ? GRUPO_COLOR_POR_NODO[nombre]
            : modo === 'texturas'
              ? GRUPO_TEXTURA_POR_NODO[nombre]
              : SLOT_CAMBIAR_POR_NODO[nombre];
        onSeleccionEspecial(id ?? null, nombre);
        return;
      }
      const accion = ACCION_POR_NODO[nombre];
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
  const aspectoPrevio = useSharedValue(0);
  const t0 = useSharedValue(0);

  // Entity del Cuadro, para aplicarle la textura del nombre (ver más abajo) y
  // para que el entity exista antes de generarla.
  const cuadroEntity = useMemo(() => modelAsset?.getFirstEntityByName(NODO_CUADRO) ?? null, [modelAsset]);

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
    return resultado;
  }, [modelAsset]);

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

  // aspectoPrevio/t0/distancia son useSharedValue de react-native-worklets-core:
  // mutar su .value desde un worklet es el uso previsto de la librería, no estado de React.
  // eslint-disable-next-line react-hooks/immutability
  RenderCallbackContext.useRenderCallback(() => {
    'worklet';
    const aspect = view.getAspectRatio();
    if (aspectoPrevio.value !== aspect) {
      // eslint-disable-next-line react-hooks/immutability
      aspectoPrevio.value = aspect;
      camera.setLensProjection(FOCAL_MM, aspect, 0.05, 50);
    }
    const now = Date.now() / 1000;
    // eslint-disable-next-line react-hooks/immutability
    if (t0.value === 0) t0.value = now;
    const t = now - t0.value;
    const yaw = BASE_YAW + yawOffset.value + SWAY_YAW * Math.sin(t * 0.5);
    const pitch = BASE_PITCH + pitchOffset.value + SWAY_PITCH * Math.sin(t * 0.37);
    const d = distancia.value;
    const eyeX = TARGET[0] + d * Math.cos(pitch) * Math.sin(yaw);
    const eyeY = TARGET[1] + d * Math.sin(pitch);
    const eyeZ = TARGET[2] + d * Math.cos(pitch) * Math.cos(yaw);
    camera.lookAt([eyeX, eyeY, eyeZ], TARGET, [0, 1, 0]);
  }, [view, camera, distancia, yawOffset, pitchOffset, aspectoPrevio, t0]);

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

  // 1 dedo = paneo pequeño y acotado; 2 dedos = zoom (pellizco); 1 dedo sin
  // apenas moverse = toque (ver UMBRAL_TOQUE_PX) y se intenta recoger una acción.
  const pinchDistance = useRef<number | null>(null);
  const panTouch = useRef<{ x: number; y: number } | null>(null);
  const toqueActual = useRef<{ x: number; y: number; pageX: number; pageY: number; movido: boolean } | null>(
    null
  );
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
          if (panTouch.current != null) {
            const dx = touch.pageX - panTouch.current.x;
            const dy = touch.pageY - panTouch.current.y;
            // eslint-disable-next-line react-hooks/immutability
            yawOffset.value = Math.min(PAN_YAW_LIMIT, Math.max(-PAN_YAW_LIMIT, yawOffset.value + dx * PAN_SPEED));
            // eslint-disable-next-line react-hooks/immutability
            pitchOffset.value = Math.min(
              PAN_PITCH_LIMIT,
              Math.max(-PAN_PITCH_LIMIT, pitchOffset.value - dy * PAN_SPEED)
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
    [distancia, yawOffset, pitchOffset, intentarToque]
  );

  return (
    <View style={styles.filamentView} {...panResponder.panHandlers}>
      <SceneCanvas model={modeloEstable} />
      {cuadroEntity != null && texturaUri != null && (
        <PanelNombreTextura entity={cuadroEntity} uri={texturaUri} />
      )}
      {Object.keys(entidadesPorGrupo).length > 0 && (
        <ColoresPersonalizados entidadesPorGrupo={entidadesPorGrupo} colores={coloresMascota} />
      )}
      {/* Solo se monta (y por tanto se aplica algo) para un grupo si hay una
          textura guardada/elegida en esta sesión: si no hay nada guardado, el
          glb ya trae su textura por defecto y no hace falta tocar nada. */}
      {Object.entries(texturasMascota).map(([grupo, texturaId]) => {
        const entidades = entidadesPorGrupoTextura[grupo];
        if (entidades == null) return null;
        return <TexturaPersonalizada key={grupo} entidades={entidades} texturaId={texturaId} />;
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
};

export function Scene3DPocScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [ultimo, setUltimo] = useState('Toca un objeto');
  const { recordDroppingUseCase, gpsService, checkIntestinalHealthAlertUseCase, updatePetUseCase } =
    useDependencies();
  const { activePet, isLoading: cargandoPet, refreshPets } = useActivePet();
  const [isDroppingVisible, setIsDroppingVisible] = useState(false);
  const [isSavingDropping, setIsSavingDropping] = useState(false);
  const [isNameEditVisible, setIsNameEditVisible] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);

  // --- Modos "Colores", "Texturas" y "Cambiar" (accesorios, Fase 2) ---
  const [modo, setModo] = useState<'normal' | 'colores' | 'texturas' | 'cambiar'>('normal');
  const [grupoColorActivo, setGrupoColorActivo] = useState<string | null>(null);
  const [grupoTexturaActivo, setGrupoTexturaActivo] = useState<string | null>(null);
  const [slotCambiarActivo, setSlotCambiarActivo] = useState<string | null>(null);
  const [coloresMascota, setColoresMascota] = useState<Record<string, string>>({});
  const [texturasMascota, setTexturasMascota] = useState<Record<string, string>>({});

  // color y textura viven en el mismo almacén ({color, texturaId} por grupo:
  // ver sceneColorStorage), pero se reparten en dos mapas planos en el
  // estado porque cada uno alimenta un componente de aplicación distinto
  // (ColoresPersonalizados / TexturaPersonalizada).
  const repartirPersonalizacion = (grupos: Record<string, PersonalizacionGrupo>) => {
    const colores: Record<string, string> = {};
    const texturas: Record<string, string> = {};
    for (const grupo in grupos) {
      if (grupos[grupo].color != null) colores[grupo] = grupos[grupo].color as string;
      if (grupos[grupo].texturaId != null) texturas[grupo] = grupos[grupo].texturaId as string;
    }
    setColoresMascota(colores);
    setTexturasMascota(texturas);
  };

  useEffect(() => {
    const petId = activePet?.id;
    (petId == null ? Promise.resolve({}) : obtenerPersonalizacionMascota(petId))
      .then(repartirPersonalizacion)
      .catch((error) => console.warn('[POC3D] No se pudo cargar la personalización guardada:', error));
  }, [activePet?.id]);

  // Sale de Colores/Texturas/Cambiar y cierra cualquier panel abierto: al
  // dejar de editar (botón otra vez, 10s sin tocar nada, o salir de la
  // pantalla) no se queda pegado en el modo, hay que volver a pulsar el
  // botón para seguir editando.
  const salirModoEdicion = useCallback(() => {
    setModo('normal');
    setGrupoColorActivo(null);
    setGrupoTexturaActivo(null);
    setSlotCambiarActivo(null);
  }, []);

  const alternarModo = (nuevo: 'colores' | 'texturas' | 'cambiar') => {
    if (modo === nuevo) {
      salirModoEdicion();
      return;
    }
    setModo(nuevo);
    setGrupoColorActivo(null);
    setGrupoTexturaActivo(null);
    setSlotCambiarActivo(null);
  };

  // 10s sin ninguna interacción (cambiar de panel, elegir color/textura,
  // restablecer...) y se sale solo del modo de edición. Cualquier cambio en
  // estas dependencias reinicia la cuenta; si el modo ya es "normal" no hay
  // temporizador que armar.
  useEffect(() => {
    if (modo === 'normal') return;
    const temporizador = setTimeout(salirModoEdicion, 10_000);
    return () => clearTimeout(temporizador);
  }, [modo, grupoColorActivo, grupoTexturaActivo, slotCambiarActivo, coloresMascota, texturasMascota, salirModoEdicion]);

  // Al salir de la pantalla (otra pestaña, p.ej. Paseo) sin haber pulsado el
  // botón de nuevo, también se sale del modo de edición; si no, al volver a
  // POC 3D se seguía en Colores/Texturas/Cambiar sin ningún aviso visible.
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
      } else if (modo === 'cambiar') {
        if (id == null) {
          setUltimo(`${nombreNodo} no se puede cambiar`);
          return;
        }
        setSlotCambiarActivo(id);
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
    try {
      const actualizado = await guardarTexturaMascota(activePet.id, grupoTexturaActivo, texturaId);
      repartirPersonalizacion(actualizado);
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
    try {
      await borrarTexturaMascota(activePet.id, grupo);
    } catch (error) {
      console.error('Error al restablecer la textura personalizada:', error);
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
    if (accion === 'nombre') {
      setIsNameEditVisible(true);
      return;
    }
    const navegar = accion ? NAVEGACION_POR_ACCION[accion] : undefined;
    if (navegar) {
      navegar(navigation);
      return;
    }
    setUltimo(accion ? `${nombre} → ${accion}` : `${nombre} (decorativo)`);
  };

  return (
    <View style={styles.container}>
      {/* Encabezado fijo, igual al de ProfileScreen (icono + "PetTracker") */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Ionicons name="paw" size={20} color="#5E6A3B" />
        <Text style={styles.headerTitle}>PetTracker</Text>
      </View>
      <Text style={styles.label}>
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
        <TouchableOpacity
          style={[styles.botonModo, modo === 'cambiar' && styles.botonModoActivo]}
          onPress={() => alternarModo('cambiar')}
        >
          <Text style={[styles.botonModoTexto, modo === 'cambiar' && styles.botonModoTextoActivo]}>
            🔄 Cambiar
          </Text>
        </TouchableOpacity>
      </View>
      <FilamentScene>
        <Scene3DPocContent
          onAccion={onAccion}
          nombreMascota={activePet?.name ?? ''}
          colorNombre={activePet?.colorNombre ?? COLOR_NOMBRE_DEFECTO}
          nombreListo={!cargandoPet && activePet != null}
          modo={modo}
          onSeleccionEspecial={onSeleccionEspecial}
          coloresMascota={coloresMascota}
          texturasMascota={texturasMascota}
        />
      </FilamentScene>
      <Text style={styles.accion}>{ultimo}</Text>
      {grupoColorActivo != null &&
        (() => {
          const grupo = grupoColorActivo;
          const tipo = TIPO_POR_GRUPO[grupo];
          const guardado = coloresMascota[grupo];
          // Sin color guardado (o recién restablecido): se marca como estado
          // inicial su aspecto original (blanco en los "multiplicativos", que
          // no tienen uno propio: no traen baseColorFactor en el glb).
          const colorActual =
            guardado != null && guardado !== RESTABLECER ? guardado : ASPECTO_ORIGINAL_POR_GRUPO[grupo] ?? '#FFFFFF';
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
              <View style={styles.paletaFila}>
                {PALETA_COLORES_OBJETOS.map((hex) => (
                  <TouchableOpacity
                    key={hex}
                    style={[styles.swatch, { backgroundColor: hex }, colorActual === hex && styles.swatchSeleccionado]}
                    onPress={() => elegirColor(hex)}
                  />
                ))}
              </View>
            </View>
          );
        })()}
      {grupoTexturaActivo != null &&
        (() => {
          const grupo = grupoTexturaActivo;
          const defecto = catalogoTexturas.grupos[grupo]?.textura_defecto;
          const actualId = texturasMascota[grupo] ?? defecto;
          const opciones = catalogoTexturas.texturas.filter((t) => t.grupos.includes(grupo));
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
              <View style={styles.texturasFila}>
                {opciones.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={styles.texturaOpcion}
                    onPress={() => elegirTextura(t.id)}
                  >
                    <Image
                      source={ARCHIVO_POR_TEXTURA_ID[t.id]}
                      style={[styles.miniaturaTextura, actualId === t.id && styles.miniaturaTexturaSeleccionada]}
                    />
                    <Text style={styles.nombreTextura}>{t.nombre}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          );
        })()}
      {slotCambiarActivo != null && (
        <View style={styles.panelInferior}>
          <View style={styles.panelCabecera}>
            <Text style={styles.panelTitulo}>Cambiar {slotCambiarActivo}</Text>
            <TouchableOpacity onPress={() => setSlotCambiarActivo(null)}>
              <Ionicons name="close" size={22} color="#333" />
            </TouchableOpacity>
          </View>
          <Text style={styles.proximamente}>Pronto: catálogo</Text>
        </View>
      )}
      <DroppingFormModal
        visible={isDroppingVisible}
        isSubmitting={isSavingDropping}
        showPlaceField
        onClose={() => setIsDroppingVisible(false)}
        onSubmit={handleSaveDropping}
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
  container: { flex: 1, backgroundColor: '#E6E6E6' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 6 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#333' },
  label: { color: '#333', textAlign: 'center', padding: 8 },
  accion: { color: '#5E6A3B', fontWeight: '600', textAlign: 'center', padding: 12, fontSize: 16 },
  filamentView: { flex: 1 },
  modosFila: { flexDirection: 'row', justifyContent: 'center', gap: 10, paddingBottom: 8 },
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
  // Sin flexWrap: con swatch de 30px y poco margen, los 9 colores entran en
  // una sola línea (justifyContent los reparte en todo el ancho del panel).
  paletaFila: { flexDirection: 'row', justifyContent: 'space-between' },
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
  proximamente: { textAlign: 'center', color: '#666', fontSize: 15, paddingBottom: 4 },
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
});
