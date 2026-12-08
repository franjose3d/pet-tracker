import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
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
}: {
  onAccion: (nombre: string, accion: string | undefined, confirmado: boolean) => void;
  nombreMascota: string;
  colorNombre: string;
  // Evita pintar primero con el '' por defecto (mientras useActivePet carga)
  // y enseguida con el nombre real: solo se pinta cuando ya hay mascota cargada.
  nombreListo: boolean;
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
    [onAccion]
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
          nombreListo={!cargandoPet && activePet != null}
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
});
