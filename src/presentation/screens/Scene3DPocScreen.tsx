import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-worklets-core';
import {
  DefaultLight,
  Entity,
  Light,
  FilamentScene,
  FilamentView,
  ModelRenderer,
  RenderCallbackContext,
  Skybox,
  useFilamentContext,
  useModel,
} from 'react-native-filament';

// Escena exportada desde Blender (ver escena-perro.json para nodos, acciones y medidas)
// Metro necesita un require() estático para resolver y empaquetar el asset.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sceneAsset = require('../../../assets/3d/escena-perro.glb');
const sceneSpec = require('../../../assets/3d/escena-perro.json') as {
  objetos: { nodo: string; accion: string | null; zona_toque: boolean }[];
};

// nombre de nodo -> acción ("Cama" -> "perfil", ...). Los Hit_* también apuntan a su acción.
const ACCION_POR_NODO: Record<string, string> = Object.fromEntries(
  sceneSpec.objetos.filter((o) => o.accion).map((o) => [o.nodo, o.accion as string])
);
const NODOS_HIT = sceneSpec.objetos.filter((o) => o.zona_toque).map((o) => o.nodo);

// --- Cámara fija (vista frontal un poco girada; se ve la correa colgada del mueble) ---
const TARGET: [number, number, number] = [0.02, 0.3, 0];
const BASE_YAW = -1.69; // rad, alrededor del eje Y
const BASE_PITCH = 0.46; // rad, inclinación hacia abajo
const SWAY_YAW = 0.05; // ±~3° de balanceo automático
const SWAY_PITCH = 0.02; // ±~1° de balanceo vertical
const DIST_INICIAL = 2.6; // metros
const DIST_MIN = 1.4; // zoom máximo
const DIST_MAX = 3.4; // zoom mínimo
const FOCAL_MM = 28;

/**
 * POC temporal: escena 3D del perro cargada con react-native-filament.
 * Elimínese junto con la entrada de navegación temporal en App.tsx cuando la Fase 0 esté validada.
 *
 * - Cámara bloqueada en una vista frontal con un balanceo automático muy suave.
 * - Solo zoom con 2 dedos (pellizco), con límites. Sin órbita ni paneo: el arrastre con
 *   1 dedo queda libre para el futuro deslizamiento entre mascotas.
 * - Tocar un objeto muestra su acción (perfil, comida, medicina, paseo, deposiciones, historial).
 * - Las cajas Hit_* (zonas de toque) se quitan de la escena para que no se vean.
 */
function Scene3DPocContent({ onAccion }: { onAccion: (texto: string) => void }) {
  const model = useModel(sceneAsset, { addToScene: false });
  const { scene, nameComponentManager, camera, view } = useFilamentContext();

  // Añadir a la escena todas las entidades menos las zonas de toque
  useEffect(() => {
    if (model.state !== 'loaded') return;
    const asset = model.asset;
    const hitIds = new Set(
      NODOS_HIT.map((n) => asset.getFirstEntityByName(n)?.id).filter((id): id is number => id != null)
    );
    const visibles = asset.getEntities().filter((e) => !hitIds.has(e.id));
    scene.addEntities(visibles);
    return () => scene.removeEntities(visibles);
  }, [model, scene]);

  const onPress = (entity: Entity) => {
    const nombre = nameComponentManager.getEntityName(entity) ?? '(sin nombre)';
    const accion = ACCION_POR_NODO[nombre];
    console.log('[POC3D] toque en', nombre, '->', accion ?? 'decorativo');
    onAccion(accion ? `${nombre} → ${accion}` : `${nombre} (decorativo)`);
  };

  // Distancia de la cámara (la cambia el pellizco desde JS y la lee el hilo de render)
  const distancia = useSharedValue(DIST_INICIAL);
  const aspectoPrevio = useSharedValue(0);
  const t0 = useSharedValue(0);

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
    const yaw = BASE_YAW + SWAY_YAW * Math.sin(t * 0.5);
    const pitch = BASE_PITCH + SWAY_PITCH * Math.sin(t * 0.37);
    const d = distancia.value;
    camera.lookAt(
      [
        TARGET[0] + d * Math.cos(pitch) * Math.sin(yaw),
        TARGET[1] + d * Math.sin(pitch),
        TARGET[2] + d * Math.cos(pitch) * Math.cos(yaw),
      ],
      TARGET,
      [0, 1, 0]
    );
  }, [view, camera, distancia, aspectoPrevio, t0]);

  // Solo responde a 2 dedos (zoom). Con 1 dedo no captura el gesto: queda libre para otros.
  const pinchDistance = useRef<number | null>(null);
  const panResponder = useMemo(
    () =>
      // Los callbacks de PanResponder solo se ejecutan en gestos, nunca durante el render;
      // distancia es un useSharedValue, mutar su .value es el uso previsto de la librería.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: (e) => e.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length >= 2,
        onPanResponderMove: (e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length < 2) {
            pinchDistance.current = null;
            return;
          }
          const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
          if (pinchDistance.current != null) {
            // Juntar dedos (dist baja) = alejar; separar = acercar
            const factor = pinchDistance.current / dist;
            // eslint-disable-next-line react-hooks/immutability
            distancia.value = Math.min(DIST_MAX, Math.max(DIST_MIN, distancia.value * factor));
          }
          pinchDistance.current = dist;
        },
        onPanResponderRelease: () => {
          pinchDistance.current = null;
        },
        onPanResponderTerminate: () => {
          pinchDistance.current = null;
        },
      }),
    [distancia]
  );

  return (
    <View style={styles.filamentView} {...panResponder.panHandlers}>
      <FilamentView style={styles.filamentView}>
        {/* Fondo gris claro de estudio (estilo opción 4) */}
        <Skybox colorInHex="#E6E6E6" />
        <DefaultLight />
        <Light type="directional" intensity={20_000} colorKelvin={6_500} direction={[-0.6, -1, -0.8]} />
        <ModelRenderer model={model} onPress={onPress} />
      </FilamentView>
    </View>
  );
}

export function Scene3DPocScreen() {
  const [ultimo, setUltimo] = useState('Toca un objeto');
  return (
    <View style={styles.container}>
      <Text style={styles.label}>POC 3D — 2 dedos: zoom</Text>
      <FilamentScene>
        <Scene3DPocContent onAccion={setUltimo} />
      </FilamentScene>
      <Text style={styles.accion}>{ultimo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E6E6E6' },
  label: { color: '#333', textAlign: 'center', padding: 8 },
  accion: { color: '#5E6A3B', fontWeight: '600', textAlign: 'center', padding: 12, fontSize: 16 },
  filamentView: { flex: 1 },
});
