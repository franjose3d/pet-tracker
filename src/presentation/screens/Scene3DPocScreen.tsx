import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRunOnJS, useSharedValue } from 'react-native-worklets-core';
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
import { DroppingFormModal, DroppingFormValues } from '../components/DroppingFormModal';
import { PetNameFormModal, PetNameFormValues } from '../components/PetNameFormModal';
import { useDependencies } from '../context/DependencyContext';
import { useActivePet } from '../context/ActivePetContext';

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

// Aislado y memoizado para que las actualizaciones del overlay del nombre
// (hasta 30 veces/seg, ver OVERLAY_INTERVALO_S) no vuelvan a renderizar la
// escena 3D: si `model`/`onPress` no cambian de identidad, React.memo evita
// tocar FilamentView/ModelRenderer y así no hay parpadeo.
const SceneCanvas = React.memo(function SceneCanvas({
  model,
  onPress,
}: {
  model: ReturnType<typeof useModel>;
  onPress: (entity: Entity) => void;
}) {
  return (
    <FilamentView style={styles.filamentView}>
      {/* Fondo gris claro de estudio (estilo opción 4) */}
      <Skybox colorInHex="#E6E6E6" />
      <DefaultLight />
      <Light type="directional" intensity={20_000} colorKelvin={6_500} direction={[-0.6, -1, -0.8]} />
      <ModelRenderer model={model} onPress={onPress} />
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

// --- Cuadro con el nombre (overlay de React Native sobre el FilamentView) ---
// El texto no está en el glb: la posición del ancla viene del JSON
// (nombre_mascota.ancla_mundo_m_gltf, ya en espacio glTF Y-arriba; coincide
// con la transformación del nodo Anchor_Nombre). La constante basta.
const ANCLA_NOMBRE_POS: [number, number, number] = [0.587, 0.712, -0.249];
const PANEL_ANCHO_M = 0.3; // nombre_mascota.area_texto_m.ancho
const PANEL_ALTO_M = 0.16; // nombre_mascota.area_texto_m.alto
const COLOR_NOMBRE_DEFECTO = '#333333';
// Cómo Filament deriva el FOV desde setLensProjection(focalMM, ...): un sensor
// 35mm de 24mm de alto, usado para el FOV vertical (tanHalfV = 12/focalMM).
// Calibrado y confirmado en el dispositivo (el punto proyectado coincidía con
// el centro del cuadro).
const SENSOR_ALTO_MM = 24;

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
}: {
  onAccion: (nombre: string, accion: string | undefined, confirmado: boolean) => void;
  nombreMascota: string;
  colorNombre: string;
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
  // Memoizado: es prop de SceneCanvas (React.memo), y una identidad nueva en
  // cada render anularía el memo y volvería a renderizar la escena 3D entera.
  const onPress = useCallback(
    (entity: Entity) => {
      const nombre = nameComponentManager.getEntityName(entity) ?? '(sin nombre)';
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
    [nameComponentManager, onAccion]
  );

  // Distancia de la cámara (la cambia el pellizco desde JS y la lee el hilo de render)
  const distancia = useSharedValue(DIST_INICIAL);
  // Paneo con 1 dedo, ya acotado a ±PAN_*_LIMIT al escribirlo (ver panResponder)
  const yawOffset = useSharedValue(0);
  const pitchOffset = useSharedValue(0);
  const aspectoPrevio = useSharedValue(0);
  const t0 = useSharedValue(0);

  // Tamaño real (en puntos RN) del View que envuelve el FilamentView, para
  // convertir las coordenadas NDC de la proyección a píxeles del overlay.
  const [overlayLayout, setOverlayLayout] = useState({ width: 0, height: 0 });
  // cx/cy: centro del ancla en NDC (-1..1, +1 arriba). medioAnchoNdc/medioAltoNdc:
  // mitad del tamaño del panel (0.30 x 0.16 m) proyectado, también en unidades NDC.
  const [overlayProy, setOverlayProy] = useState<{
    cx: number;
    cy: number;
    medioAnchoNdc: number;
    medioAltoNdc: number;
    visible: boolean;
  } | null>(null);

  // Puente worklet -> JS: no se añade react-native-reanimated solo para esto,
  // ya que react-native-worklets-core (ya instalado) trae su propio runOnJS.
  const actualizarOverlay = useRunOnJS(
    (cx: number, cy: number, medioAnchoNdc: number, medioAltoNdc: number, visible: number) => {
      setOverlayProy({ cx, cy, medioAnchoNdc, medioAltoNdc, visible: visible === 1 });
    },
    []
  );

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

    // --- Proyección del ancla del cuadro a coordenadas de pantalla (overlay RN) ---
    // Misma base que usa lookAt: adelante (hacia el objetivo), derecha y
    // arriba ortogonalizado, para no duplicar una cámara distinta a la real.
    // Se recalcula en cada frame (sin limitar a ~30fps): la cámara se mueve
    // en cada frame nativo, y limitar el overlay a una tasa menor lo deja
    // visiblemente a la zaga durante un paneo rápido.
    const fx = TARGET[0] - eyeX;
    const fy = TARGET[1] - eyeY;
    const fz = TARGET[2] - eyeZ;
    const fLen = Math.sqrt(fx * fx + fy * fy + fz * fz);
    const fwX = fx / fLen;
    const fwY = fy / fLen;
    const fwZ = fz / fLen;
    // derecha = normalize(cross(adelante, [0,1,0]))
    const rX0 = -fwZ;
    const rZ0 = fwX;
    const rLen = Math.sqrt(rX0 * rX0 + rZ0 * rZ0);
    const rX = rX0 / rLen;
    const rZ = rZ0 / rLen;
    // arriba_cámara = cross(derecha, adelante); derecha.y es 0
    const upX = -rZ * fwY;
    const upY = rZ * fwX - rX * fwZ;
    const upZ = rX * fwY;

    const tanHalfV = SENSOR_ALTO_MM / 2 / FOCAL_MM;
    const tanHalfH = tanHalfV * aspect;

    const proyectar = (px: number, py: number, pz: number) => {
      const dx = px - eyeX;
      const dy = py - eyeY;
      const dz = pz - eyeZ;
      const vx = dx * rX + dz * rZ; // right.y es 0 (cross(adelante,[0,1,0]))
      const vy = dx * upX + dy * upY + dz * upZ;
      // dot(P-eye, adelante): positivo cuando P está delante de la cámara
      // (adelante apunta de eye hacia target, hacia dentro de la escena).
      const vzDelante = dx * fwX + dy * fwY + dz * fwZ;
      return {
        ndcX: vx / (vzDelante * tanHalfH),
        ndcY: vy / (vzDelante * tanHalfV),
        delante: vzDelante > 0,
      };
    };

    const [ax, ay, az] = ANCLA_NOMBRE_POS;
    const centro = proyectar(ax, ay, az);
    const bordeAncho = proyectar(
      ax + rX * (PANEL_ANCHO_M / 2),
      ay,
      az + rZ * (PANEL_ANCHO_M / 2)
    );
    const bordeAlto = proyectar(
      ax + upX * (PANEL_ALTO_M / 2),
      ay + upY * (PANEL_ALTO_M / 2),
      az + upZ * (PANEL_ALTO_M / 2)
    );

    actualizarOverlay(
      centro.ndcX,
      centro.ndcY,
      Math.abs(bordeAncho.ndcX - centro.ndcX),
      Math.abs(bordeAlto.ndcY - centro.ndcY),
      centro.delante ? 1 : 0
    );
  }, [view, camera, distancia, yawOffset, pitchOffset, aspectoPrevio, t0, actualizarOverlay]);

  // 1 dedo = paneo pequeño y acotado; 2 dedos = zoom (pellizco).
  const pinchDistance = useRef<number | null>(null);
  const panTouch = useRef<{ x: number; y: number } | null>(null);
  const panResponder = useMemo(
    () =>
      // Los callbacks de PanResponder solo se ejecutan en gestos, nunca durante el render;
      // distancia/yawOffset/pitchOffset son useSharedValue, mutar su .value es el uso
      // previsto de la librería.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length >= 2) {
            panTouch.current = null;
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
        },
        onPanResponderTerminate: () => {
          pinchDistance.current = null;
          panTouch.current = null;
        },
      }),
    [distancia, yawOffset, pitchOffset]
  );

  const overlayEstilo =
    overlayProy?.visible && overlayLayout.width > 0
      ? (() => {
          const centroXpx = ((overlayProy.cx + 1) / 2) * overlayLayout.width;
          const centroYpx = ((1 - overlayProy.cy) / 2) * overlayLayout.height;
          const anchoPx = overlayProy.medioAnchoNdc * overlayLayout.width;
          const altoPx = overlayProy.medioAltoNdc * overlayLayout.height;
          return {
            left: centroXpx - anchoPx / 2,
            top: centroYpx - altoPx / 2,
            width: anchoPx,
            height: altoPx,
          };
        })()
      : null;

  return (
    <View
      style={styles.filamentView}
      onLayout={(e) => setOverlayLayout(e.nativeEvent.layout)}
      {...panResponder.panHandlers}
    >
      <SceneCanvas model={modeloEstable} onPress={onPress} />
      {overlayEstilo && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.nombreOverlay,
              {
                left: overlayEstilo.left,
                top: overlayEstilo.top,
                width: overlayEstilo.width,
                height: overlayEstilo.height,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.nombreTexto, { color: colorNombre }]}
            >
              {nombreMascota}
            </Text>
          </View>
        </>
      )}
    </View>
  );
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
  const { activePet, refreshPets } = useActivePet();
  const [isDroppingVisible, setIsDroppingVisible] = useState(false);
  const [isSavingDropping, setIsSavingDropping] = useState(false);
  const [isNameEditVisible, setIsNameEditVisible] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);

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
      <Text style={styles.label}>2 dedos: zoom · doble toque: acción</Text>
      <FilamentScene>
        <Scene3DPocContent
          onAccion={onAccion}
          nombreMascota={activePet?.name ?? ''}
          colorNombre={activePet?.colorNombre ?? COLOR_NOMBRE_DEFECTO}
        />
      </FilamentScene>
      <Text style={styles.accion}>{ultimo}</Text>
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
  nombreOverlay: { position: 'absolute', justifyContent: 'center', alignItems: 'center' },
  nombreTexto: { fontSize: 40, fontWeight: 'bold', textAlign: 'center' },
});
