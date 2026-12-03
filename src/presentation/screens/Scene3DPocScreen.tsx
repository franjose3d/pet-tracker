import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, PixelRatio, StyleSheet, Text, View } from 'react-native';
import {
  Camera,
  DefaultLight,
  Entity,
  Light,
  FilamentScene,
  FilamentView,
  ModelRenderer,
  useCameraManipulator,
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

/**
 * POC temporal: escena 3D del perro cargada con react-native-filament.
 * Elimínese junto con la entrada de navegación temporal en App.tsx cuando la Fase 0 esté validada.
 *
 * - Gestos: 1 dedo = orbitar, 2 dedos = zoom.
 * - Tocar un objeto muestra su acción (perfil, comida, medicina, paseo, deposiciones, historial).
 * - Las cajas Hit_* (zonas de toque) se quitan de la escena para que no se vean.
 *   Nota: el picking de Filament solo detecta mallas visibles, así que de momento el toque
 *   se resuelve sobre los objetos reales; las Hit_* quedan para una fase posterior.
 */
function Scene3DPocContent({ onAccion }: { onAccion: (texto: string) => void }) {
  const model = useModel(sceneAsset, { addToScene: false });
  const { scene, nameComponentManager } = useFilamentContext();

  // Añadir a la escena todas las entidades menos las zonas de toque
  useEffect(() => {
    if (model.state !== 'loaded') return;
    const asset = model.asset;
    const hitIds = new Set(
      NODOS_HIT.map((n) => asset.getFirstEntityByName(n)?.id).filter((id): id is number => id != null)
    );
    const visibles = asset.getEntities().filter((e) => !hitIds.has(e.id));
    scene.addEntities(visibles);
    console.log('[POC3D] escena cargada:', visibles.length, 'entidades,', hitIds.size, 'zonas de toque ocultas');
    return () => scene.removeEntities(visibles);
  }, [model, scene]);

  const onPress = (entity: Entity) => {
    const nombre = nameComponentManager.getEntityName(entity) ?? '(sin nombre)';
    const accion = ACCION_POR_NODO[nombre];
    console.log('[POC3D] toque en', nombre, '->', accion ?? 'decorativo');
    onAccion(accion ? `${nombre} → ${accion}` : `${nombre} (decorativo)`);
  };

  const cameraManipulator = useCameraManipulator({
    orbitHomePosition: [1.2, 1.0, 1.4], // vista 3/4 de la escena (≈1,2 m de lado)
    targetPosition: [0, 0.25, 0],
    orbitSpeed: [0.003, 0.003],
    zoomSpeed: [0.005],
  });

  // Filament trabaja en píxeles del viewport con el origen ABAJO a la izquierda.
  const viewHeight = useRef(0);
  const pinchDistance = useRef<number | null>(null);
  const toViewport = (x: number, y: number) => {
    const r = PixelRatio.get();
    return [x * r, (viewHeight.current - y) * r] as const;
  };

  const panResponder = useMemo(
    () =>
      // Los callbacks de PanResponder solo se ejecutan en gestos, nunca durante el render;
      // leen viewHeight/pinchDistance.current como manejadores de evento, no en el render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          const [x, y] = toViewport(locationX, locationY);
          cameraManipulator?.grabBegin(x, y, false);
        },
        onPanResponderMove: (e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy);
            if (pinchDistance.current != null) {
              const delta = pinchDistance.current - dist; // >0 al juntar dedos = alejar
              const [x, y] = toViewport(e.nativeEvent.locationX, e.nativeEvent.locationY);
              cameraManipulator?.scroll(x, y, delta);
            }
            pinchDistance.current = dist;
            return;
          }
          pinchDistance.current = null;
          const { locationX, locationY } = e.nativeEvent;
          const [x, y] = toViewport(locationX, locationY);
          cameraManipulator?.grabUpdate(x, y);
        },
        onPanResponderRelease: () => {
          pinchDistance.current = null;
          cameraManipulator?.grabEnd();
        },
        onPanResponderTerminate: () => {
          pinchDistance.current = null;
          cameraManipulator?.grabEnd();
        },
      }),
    [cameraManipulator]
  );

  return (
    <View
      style={styles.filamentView}
      onLayout={(e) => {
        viewHeight.current = e.nativeEvent.layout.height;
      }}
      {...panResponder.panHandlers}
    >
      <FilamentView style={styles.filamentView}>
        <Camera cameraManipulator={cameraManipulator} />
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
      <Text style={styles.label}>POC 3D — 1 dedo: girar · 2 dedos: zoom</Text>
      <FilamentScene>
        <Scene3DPocContent onAccion={setUltimo} />
      </FilamentScene>
      <Text style={styles.accion}>{ultimo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111' },
  label: { color: '#fff', textAlign: 'center', padding: 8 },
  accion: { color: '#ffd27a', textAlign: 'center', padding: 12, fontSize: 16 },
  filamentView: { flex: 1 },
});
