import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActivePet } from '../context/ActivePetContext';
import { RootStackParamList } from '../navigation/RootStackParamList';
import {
  catalogoColores,
  catalogoFondos,
  catalogoPiezas,
  catalogoTexturas,
  ESPECIE_POR_PET_SPECIES,
  FONDO_DEFECTO,
  grupoJuguete,
  idColor,
  idFondo,
  idPieza,
  idTextura,
  miniaturaDe,
  miniaturaFondoDe,
  PruebaTienda,
  SLOTS_JUGUETE,
  SlotJuguete,
} from '../utils/catalogoTienda';
import {
  borrarPiezaMascota,
  comprarItemTienda,
  EstadoTienda,
  guardarFondoMascota,
  guardarPiezaMascota,
  guardarTexturaMascota,
  obtenerEstadoTienda,
  obtenerFondoMascota,
  obtenerPersonalizacionMascota,
  PersonalizacionGrupo,
  reiniciarEstadoTienda,
} from '../utils/sceneColorStorage';

type TipoAplicacion = 'color' | 'textura' | 'pieza' | 'fondo';

interface ItemTienda {
  id: string; // con namespace (ver idPieza/idTextura/idColor/idFondo)
  nombre: string;
  miniatura?: number;
  hex?: string; // colores y "gris" de fondos (para el swatch; no hay miniatura de imagen)
  precioPuntos: number;
  tipoAplicacion: TipoAplicacion;
  // tipo de pieza (p.ej. "cama") o grupo de textura (p.ej. "habitacion_paredes");
  // vacío para colores/fondos, que no tienen un objeto de la escena como destino.
  grupo: string;
  valor: string; // id real (sin namespace) de pieza/textura/color/fondo
  especie?: 'perro' | 'gato';
}

function piezasDeTipo(tipo: string): ItemTienda[] {
  return catalogoPiezas.piezas
    .filter((p) => p.tipo === tipo)
    .map((p) => ({
      id: idPieza(p.id),
      nombre: p.nombre,
      miniatura: miniaturaDe(p.miniatura),
      precioPuntos: p.precio_puntos,
      tipoAplicacion: 'pieza' as const,
      grupo: p.tipo,
      valor: p.id,
      especie: p.especie,
    }));
}
function texturasDeGrupo(grupoCatalogo: string): ItemTienda[] {
  return catalogoTexturas.texturas
    .filter((t) => t.en_app && t.grupos.includes(grupoCatalogo))
    .map((t) => ({
      id: idTextura(t.id),
      nombre: t.nombre,
      miniatura: miniaturaDe(t.miniatura),
      precioPuntos: t.precio_puntos,
      tipoAplicacion: 'textura' as const,
      grupo: grupoCatalogo,
      valor: t.id,
    }));
}
const ITEMS_COLORES: ItemTienda[] = catalogoColores.colores.map((c) => ({
  id: idColor(c.id),
  nombre: c.nombre,
  hex: c.hex,
  precioPuntos: c.precio_puntos,
  tipoAplicacion: 'color' as const,
  grupo: '',
  valor: c.id,
}));
const ITEMS_FONDOS: ItemTienda[] = catalogoFondos.fondos.map((f) => ({
  id: idFondo(f.id),
  nombre: f.nombre,
  miniatura: miniaturaFondoDe(f.miniatura),
  hex: f.color,
  precioPuntos: f.precio_puntos,
  tipoAplicacion: 'fondo' as const,
  grupo: '',
  valor: f.id,
}));

// Categorías de la Tienda: las "tipo" de catalogo-piezas.json, más "Paredes"
// (texturas de habitacion_paredes), "Colores" (catalogo-colores.json) y
// "Fondos" (catalogo-fondos.json). Las texturas de alfombra aparecen en
// "Moquetas", junto a la pieza de catálogo del mismo tipo (ver encargo de la
// Tienda). `icono` es solo para el botón grande de la pantalla de inicio.
const CATEGORIAS: { key: string; etiqueta: string; icono: string; items: ItemTienda[] }[] = [
  { key: 'cama', etiqueta: 'Camas', icono: '🛏️', items: piezasDeTipo('cama') },
  { key: 'mueble', etiqueta: 'Muebles', icono: '🪑', items: piezasDeTipo('mueble') },
  {
    key: 'moqueta',
    etiqueta: 'Moquetas',
    icono: '🧶',
    items: [...piezasDeTipo('moqueta'), ...texturasDeGrupo('alfombra')],
  },
  { key: 'arenero', etiqueta: 'Areneros', icono: '📦', items: piezasDeTipo('arenero') },
  { key: 'comedero', etiqueta: 'Comederos', icono: '🍽️', items: piezasDeTipo('comedero') },
  { key: 'correa', etiqueta: 'Correas', icono: '🦮', items: piezasDeTipo('correa') },
  { key: 'cuadro', etiqueta: 'Cuadros', icono: '🖼️', items: piezasDeTipo('cuadro') },
  { key: 'juguete', etiqueta: 'Juguetes', icono: '🧸', items: piezasDeTipo('juguete') },
  { key: 'paredes', etiqueta: 'Paredes', icono: '🧱', items: texturasDeGrupo('habitacion_paredes') },
  { key: 'colores', etiqueta: 'Colores', icono: '🎨', items: ITEMS_COLORES },
  { key: 'fondos', etiqueta: 'Fondos', icono: '🌄', items: ITEMS_FONDOS },
];

function piezaActivaPorTipo(tipo: string, grupos: Record<string, PersonalizacionGrupo>): string | undefined {
  return grupos[tipo]?.piezaId ?? catalogoPiezas.piezas.find((p) => p.tipo === tipo && p.en_escena)?.id;
}
function texturaActivaPorGrupo(grupo: string, grupos: Record<string, PersonalizacionGrupo>): string | undefined {
  return grupos[grupo]?.texturaId ?? catalogoTexturas.grupos[grupo]?.textura_defecto;
}
// Un juguete (a diferencia del resto de piezas) puede estar en cualquiera de
// 3 slots independientes (ver SlotJuguete/grupoJuguete): esto busca en cuál,
// si en alguno, está puesto un id de juguete concreto ahora mismo.
function slotDelJuguete(piezaId: string, grupos: Record<string, PersonalizacionGrupo>): SlotJuguete | undefined {
  return SLOTS_JUGUETE.find((slot) => grupos[grupoJuguete(slot)]?.piezaId === piezaId);
}
// Primer slot libre (sin piezaId), o 1 si los tres están ocupados (se deja
// que el usuario elija otro desde el selector, nunca se bloquea).
function primerSlotLibre(grupos: Record<string, PersonalizacionGrupo>): SlotJuguete {
  return SLOTS_JUGUETE.find((slot) => grupos[grupoJuguete(slot)]?.piezaId == null) ?? 1;
}

/**
 * Pantalla de la Tienda (apilada por encima de "Tabs"): la escena 3D de POC
 * 3D sigue montada debajo sin desmontarse (ver Scene3DPocScreen, que pausa su
 * dibujado mientras no está enfocada). Todo sale de los catálogos JSON
 * (catalogoTienda): nada de nombres/precios hardcodeados aquí.
 *
 * Navegación en dos pasos: con categoriaActiva === null se ve la pantalla de
 * inicio (cuadrícula de categorías); al elegir una se abre su sección (lista
 * de artículos) con un botón "‹ Categorías" para volver. Así solo se montan
 * las miniaturas de la sección abierta, nunca las de las demás.
 */
export function TiendaScreen() {
  const navigation = useNavigation();
  // categoriaInicial/slotDestino: los manda Scene3DPocScreen al pulsar
  // "Cambiar" en la hoja de un juguete (ver 3 slots de juguete). "as never"
  // porque esta pantalla puede abrirse de formas que no comparten un
  // RootParamList global tipado (igual que el resto de navegación cruzada de
  // este proyecto, ver Scene3DPocScreen).
  const route = useRoute<RouteProp<RootStackParamList, 'Tienda'>>();
  const insets = useSafeAreaInsets();
  const { activePet } = useActivePet();
  const [grupos, setGrupos] = useState<Record<string, PersonalizacionGrupo>>({});
  const [estadoTienda, setEstadoTienda] = useState<EstadoTienda>({ puntos: 0, comprados: [] });
  const [fondoActivo, setFondoActivo] = useState<string>(FONDO_DEFECTO);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [categoriaActiva, setCategoriaActiva] = useState<string | null>(route.params?.categoriaInicial ?? null);
  const [itemSeleccionado, setItemSeleccionado] = useState<ItemTienda | null>(null);
  // Slot elegido en la hoja de un juguete (ver filaSlots más abajo); se
  // recalcula cada vez que se abre un juguete concreto (abrirItem).
  const [slotElegido, setSlotElegido] = useState<SlotJuguete>(1);

  const especieMascota = activePet?.species != null ? ESPECIE_POR_PET_SPECIES[activePet.species] : undefined;

  // Al abrir un juguete, el slot por defecto es: donde ya esté puesto, o si
  // no el que mandó "Cambiar" desde la escena (route.params.slotDestino), o
  // si no el primero libre.
  function abrirItem(item: ItemTienda) {
    if (item.tipoAplicacion === 'pieza' && item.grupo === 'juguete') {
      setSlotElegido(slotDelJuguete(item.valor, grupos) ?? route.params?.slotDestino ?? primerSlotLibre(grupos));
    }
    setItemSeleccionado(item);
  }

  // Si el mismo juguete ya estaba en OTRO slot, lo mueve (lo quita de allí)
  // en vez de dejarlo duplicado en dos sitios a la vez.
  async function moverJugueteFuera(petId: string, piezaId: string, slotDestino: SlotJuguete) {
    for (const slot of SLOTS_JUGUETE) {
      if (slot !== slotDestino && grupos[grupoJuguete(slot)]?.piezaId === piezaId) {
        await borrarPiezaMascota(petId, grupoJuguete(slot));
      }
    }
  }

  // Se recarga cada vez que se entra en la Tienda (comprados/equipado pueden
  // haber cambiado desde la última vez, y por una compra/equipamiento hecho
  // en esta misma visita).
  const cargar = useCallback(() => {
    const petId = activePet?.id;
    if (petId == null) {
      setGrupos({});
      setEstadoTienda({ puntos: 0, comprados: [] });
      setFondoActivo(FONDO_DEFECTO);
      setCargando(false);
      return;
    }
    setCargando(true);
    Promise.all([obtenerPersonalizacionMascota(petId), obtenerEstadoTienda(petId), obtenerFondoMascota(petId)])
      .then(([g, e, fondoId]) => {
        setGrupos(g);
        setEstadoTienda(e);
        setFondoActivo(fondoId);
      })
      .catch((error) => console.warn('[Tienda] No se pudo cargar el estado:', error))
      .finally(() => setCargando(false));
  }, [activePet?.id]);

  useFocusEffect(cargar);

  // Categorías con elementos (tras filtrar por especie, si el campo existe en
  // la pieza); con 0 artículos no aparecen ni en el inicio ni en ninguna parte.
  const categoriasConItems = useMemo(
    () =>
      CATEGORIAS.map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => item.especie == null || especieMascota == null || item.especie === especieMascota),
      })).filter((cat) => cat.items.length > 0),
    [especieMascota]
  );

  const categoriaInfo = categoriasConItems.find((c) => c.key === categoriaActiva) ?? null;
  const itemsCategoria = categoriaInfo?.items ?? [];

  // Un juguete no tiene un único grupo fijo como el resto de piezas (puede
  // ir en cualquiera de 3 slots): esto resuelve a cuál de verdad, según el
  // slot elegido en la hoja (ver filaSlots).
  function grupoDestino(item: ItemTienda): string {
    return item.tipoAplicacion === 'pieza' && item.grupo === 'juguete' ? grupoJuguete(slotElegido) : item.grupo;
  }

  function estadoItem(item: ItemTienda): 'equipado' | 'tuyo' | 'precio' {
    const equipado =
      item.tipoAplicacion === 'pieza'
        ? item.grupo === 'juguete'
          ? slotDelJuguete(item.valor, grupos) != null
          : piezaActivaPorTipo(item.grupo, grupos) === item.valor
        : item.tipoAplicacion === 'textura'
          ? texturaActivaPorGrupo(item.grupo, grupos) === item.valor
          : item.tipoAplicacion === 'fondo'
            ? fondoActivo === item.valor
            : false;
    if (equipado) return 'equipado';
    if (item.precioPuntos <= 0 || estadoTienda.comprados.includes(item.id)) return 'tuyo';
    return 'precio';
  }

  async function equipar(item: ItemTienda) {
    if (activePet == null || item.tipoAplicacion === 'color') return;
    setGuardando(true);
    try {
      if (item.tipoAplicacion === 'fondo') {
        await guardarFondoMascota(activePet.id, item.valor);
        setFondoActivo(item.valor);
      } else {
        const grupo = grupoDestino(item);
        if (item.tipoAplicacion === 'pieza' && item.grupo === 'juguete') {
          await moverJugueteFuera(activePet.id, item.valor, slotElegido);
        }
        const actualizado =
          item.tipoAplicacion === 'pieza'
            ? await guardarPiezaMascota(activePet.id, grupo, item.valor)
            : await guardarTexturaMascota(activePet.id, grupo, item.valor);
        setGrupos(actualizado);
      }
      setItemSeleccionado(null);
    } catch (error) {
      console.error('Error al equipar:', error);
      Alert.alert('No se pudo equipar', 'Ocurrió un problema al guardar el cambio.');
    } finally {
      setGuardando(false);
    }
  }

  async function comprar(item: ItemTienda) {
    if (activePet == null) return;
    setGuardando(true);
    try {
      const estado = await comprarItemTienda(activePet.id, item.id, item.precioPuntos);
      setEstadoTienda(estado);
      if (item.tipoAplicacion === 'pieza' || item.tipoAplicacion === 'textura') {
        const grupo = grupoDestino(item);
        if (item.tipoAplicacion === 'pieza' && item.grupo === 'juguete') {
          await moverJugueteFuera(activePet.id, item.valor, slotElegido);
        }
        const actualizado =
          item.tipoAplicacion === 'pieza'
            ? await guardarPiezaMascota(activePet.id, grupo, item.valor)
            : await guardarTexturaMascota(activePet.id, grupo, item.valor);
        setGrupos(actualizado);
      } else if (item.tipoAplicacion === 'fondo') {
        await guardarFondoMascota(activePet.id, item.valor);
        setFondoActivo(item.valor);
      }
      setItemSeleccionado(null);
    } catch (error) {
      console.error('Error al comprar:', error);
      Alert.alert('No se pudo comprar', error instanceof Error ? error.message : 'Ocurrió un problema.');
    } finally {
      setGuardando(false);
    }
  }

  function probar(item: ItemTienda) {
    const prueba: PruebaTienda = {
      itemId: item.id,
      precioPuntos: item.precioPuntos,
      tipoAplicacion: item.tipoAplicacion,
      // Para un juguete: ver grupoDestino. Si el mismo juguete sigue
      // realmente puesto en otro slot mientras se prueba en este, se vería
      // en los dos a la vez hasta Confirmar/Deshacer; caso raro (probar un
      // juguete que ya tienes puesto, apuntando a OTRO slot) y no destructivo
      // (nada se guarda hasta Confirmar), así que se deja así a propósito.
      grupo: grupoDestino(item),
      valor: item.valor,
    };
    setItemSeleccionado(null);
    // "Tabs" ya está en el stack (debajo de esta pantalla): navegar ahí la
    // despila y enfoca la pestaña POC 3D con el param de la prueba. No hay un
    // RootParamList global declarado (ver RootStackParamList), así que esta
    // navegación cruzada de stack/pestaña se tipa como `any`, igual que el
    // resto del proyecto (ver Scene3DPocScreen).
    (navigation as any).navigate('Tabs', { screen: 'Scene3DPoc', params: { prueba } });
  }

  // Reinicio de pruebas (sin pagos reales ni backend): vuelve a los puntos
  // iniciales y vacía lo comprado. No toca lo ya equipado en la escena (ver
  // sceneColorStorage: son dos almacenes separados).
  function reiniciarTienda() {
    if (activePet == null) return;
    Alert.alert('Reiniciar la Tienda', 'Vuelve a los puntos iniciales y borra todo lo comprado. ¿Seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Reiniciar',
        style: 'destructive',
        onPress: () => {
          reiniciarEstadoTienda(activePet.id)
            .then(setEstadoTienda)
            .catch((error) => console.error('Error al reiniciar la tienda:', error));
        },
      },
    ]);
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.botonVolver}>
          <Ionicons name="chevron-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitulo}>Tienda</Text>
        <View style={styles.puntosFila}>
          <Ionicons name="star" size={16} color="#C8A200" />
          <Text style={styles.puntosTexto}>{estadoTienda.puntos} pts</Text>
          <TouchableOpacity onPress={reiniciarTienda} style={styles.botonReiniciar}>
            <Ionicons name="refresh" size={16} color="#666" />
          </TouchableOpacity>
        </View>
      </View>

      {cargando ? (
        <ActivityIndicator style={styles.cargando} size="large" color="#5E6A3B" />
      ) : categoriaInfo == null ? (
        <ScrollView contentContainerStyle={styles.gridCategorias}>
          {categoriasConItems.map((cat) => (
            <TouchableOpacity
              key={cat.key}
              style={styles.botonCategoria}
              onPress={() => setCategoriaActiva(cat.key)}
            >
              <Text style={styles.iconoCategoria}>{cat.icono}</Text>
              <Text style={styles.nombreCategoria}>{cat.etiqueta}</Text>
              <Text style={styles.contadorCategoria}>
                {cat.items.length} artículo{cat.items.length === 1 ? '' : 's'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <>
          <View style={styles.filaSeccion}>
            <TouchableOpacity style={styles.botonVolverCategorias} onPress={() => setCategoriaActiva(null)}>
              <Ionicons name="chevron-back" size={18} color="#5E6A3B" />
              <Text style={styles.botonVolverCategoriasTexto}>Categorías</Text>
            </TouchableOpacity>
            <Text style={styles.tituloSeccion}>{categoriaInfo.etiqueta}</Text>
          </View>
          <FlatList
            data={itemsCategoria}
            keyExtractor={(item) => item.id}
            numColumns={2}
            initialNumToRender={6}
            columnWrapperStyle={styles.filaGrid}
            contentContainerStyle={styles.grid}
            renderItem={({ item }) => {
              const estado = estadoItem(item);
              // Las miniaturas de Fondos son verticales (9:16, ver
              // catalogo-fondos.json v2), a diferencia del resto de
              // categorías (piezas/texturas/colores), que son cuadradas.
              const estiloMiniatura = item.tipoAplicacion === 'fondo' ? styles.miniaturaFondo : styles.miniatura;
              return (
                <TouchableOpacity style={styles.tarjeta} onPress={() => abrirItem(item)}>
                  {item.miniatura != null ? (
                    <Image source={item.miniatura} style={estiloMiniatura} resizeMode="cover" />
                  ) : (
                    <View style={[estiloMiniatura, { backgroundColor: item.hex ?? '#eee' }]} />
                  )}
                  <Text style={styles.nombreTarjeta} numberOfLines={1}>
                    {item.nombre}
                  </Text>
                  <Text style={[styles.estadoTarjeta, estado === 'equipado' && styles.estadoEquipado]}>
                    {estado === 'equipado' ? 'Equipado' : estado === 'tuyo' ? 'Tuyo' : `${item.precioPuntos} pts`}
                  </Text>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={<Text style={styles.vacio}>No hay nada en esta categoría todavía.</Text>}
          />
        </>
      )}

      <Modal visible={itemSeleccionado != null} transparent animationType="slide" onRequestClose={() => setItemSeleccionado(null)}>
        <TouchableOpacity style={styles.fondoHoja} activeOpacity={1} onPress={() => setItemSeleccionado(null)}>
          {itemSeleccionado != null && (
            <TouchableOpacity
              activeOpacity={1}
              style={[styles.hoja, { paddingBottom: 20 + insets.bottom }]}
              onPress={() => {}}
            >
              {itemSeleccionado.miniatura != null ? (
                <Image
                  source={itemSeleccionado.miniatura}
                  style={itemSeleccionado.tipoAplicacion === 'fondo' ? styles.imagenGrandeFondo : styles.imagenGrande}
                  resizeMode="cover"
                />
              ) : (
                <View
                  style={[
                    itemSeleccionado.tipoAplicacion === 'fondo' ? styles.imagenGrandeFondo : styles.imagenGrande,
                    { backgroundColor: itemSeleccionado.hex ?? '#eee' },
                  ]}
                />
              )}
              <Text style={styles.nombreHoja}>{itemSeleccionado.nombre}</Text>
              {itemSeleccionado.tipoAplicacion === 'pieza' && itemSeleccionado.grupo === 'juguete' ? (
                (() => {
                  // Los juguetes no se "equipan y listo" como el resto de
                  // piezas: pueden moverse de slot en cualquier momento, así
                  // que aquí nunca se ocultan los botones por estar ya puesto.
                  const estado = estadoItem(itemSeleccionado);
                  const slotActual = slotDelJuguete(itemSeleccionado.valor, grupos);
                  return (
                    <>
                      <Text style={styles.precioHoja}>
                        {slotActual != null
                          ? `Puesto en el slot ${slotActual}`
                          : estado === 'tuyo'
                            ? 'Ya es tuyo'
                            : `${itemSeleccionado.precioPuntos} puntos`}
                      </Text>
                      <View style={styles.filaSlots}>
                        {SLOTS_JUGUETE.map((slot) => {
                          const idOcupante = grupos[grupoJuguete(slot)]?.piezaId;
                          const nombreOcupante =
                            idOcupante != null && idOcupante !== itemSeleccionado.valor
                              ? catalogoPiezas.piezas.find((p) => p.id === idOcupante)?.nombre
                              : undefined;
                          return (
                            <TouchableOpacity
                              key={slot}
                              style={[styles.botonSlot, slotElegido === slot && styles.botonSlotElegido]}
                              onPress={() => setSlotElegido(slot)}
                            >
                              <Text
                                style={[styles.botonSlotTexto, slotElegido === slot && styles.botonSlotTextoElegido]}
                              >
                                Slot {slot}
                              </Text>
                              {nombreOcupante != null && (
                                <Text style={styles.botonSlotOcupante} numberOfLines={1}>
                                  {nombreOcupante}
                                </Text>
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <View style={styles.botonesHoja}>
                        <TouchableOpacity
                          style={styles.botonPrimario}
                          disabled={guardando}
                          onPress={() => (estado === 'precio' ? comprar(itemSeleccionado) : equipar(itemSeleccionado))}
                        >
                          <Text style={styles.botonPrimarioTexto}>
                            {estado === 'precio' ? 'Comprar' : `Poner en el slot ${slotElegido}`}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.botonSecundario} onPress={() => probar(itemSeleccionado)}>
                          <Text style={styles.botonSecundarioTexto}>Probar</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  );
                })()
              ) : (
                <>
                  {(() => {
                    const estado = estadoItem(itemSeleccionado);
                    return (
                      <Text style={styles.precioHoja}>
                        {estado === 'equipado'
                          ? 'Ya está equipado'
                          : estado === 'tuyo'
                            ? 'Ya es tuyo'
                            : `${itemSeleccionado.precioPuntos} puntos`}
                      </Text>
                    );
                  })()}
                  <View style={styles.botonesHoja}>
                    {estadoItem(itemSeleccionado) !== 'equipado' &&
                      (estadoItem(itemSeleccionado) === 'tuyo' ? (
                        itemSeleccionado.tipoAplicacion !== 'color' && (
                          <TouchableOpacity
                            style={styles.botonPrimario}
                            disabled={guardando}
                            onPress={() => equipar(itemSeleccionado)}
                          >
                            <Text style={styles.botonPrimarioTexto}>Equipar</Text>
                          </TouchableOpacity>
                        )
                      ) : (
                        <TouchableOpacity
                          style={styles.botonPrimario}
                          disabled={guardando}
                          onPress={() => comprar(itemSeleccionado)}
                        >
                          <Text style={styles.botonPrimarioTexto}>Comprar</Text>
                        </TouchableOpacity>
                      ))}
                    {itemSeleccionado.tipoAplicacion !== 'color' && estadoItem(itemSeleccionado) !== 'equipado' && (
                      <TouchableOpacity style={styles.botonSecundario} onPress={() => probar(itemSeleccionado)}>
                        <Text style={styles.botonSecundarioTexto}>Probar</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  botonVolver: { padding: 4 },
  headerTitulo: { flex: 1, fontSize: 18, fontWeight: 'bold', color: '#333', textAlign: 'center' },
  puntosFila: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 60, justifyContent: 'flex-end' },
  puntosTexto: { color: '#333', fontWeight: '600' },
  botonReiniciar: { padding: 4 },
  cargando: { marginTop: 40 },
  // Pantalla de inicio: cuadrícula de categorías (2 columnas).
  gridCategorias: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, gap: 10 },
  botonCategoria: {
    width: '47%',
    backgroundColor: '#f8f8f8',
    borderRadius: 14,
    paddingVertical: 20,
    alignItems: 'center',
    gap: 4,
  },
  iconoCategoria: { fontSize: 34 },
  nombreCategoria: { fontSize: 15, fontWeight: '700', color: '#333' },
  contadorCategoria: { fontSize: 12, color: '#999' },
  // Cabecera de una sección abierta.
  filaSeccion: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  botonVolverCategorias: { flexDirection: 'row', alignItems: 'center' },
  botonVolverCategoriasTexto: { color: '#5E6A3B', fontWeight: '600', fontSize: 14 },
  tituloSeccion: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700', color: '#333', marginRight: 60 },
  // Lista de artículos de una sección (FlatList numColumns={2}).
  grid: { padding: 10, gap: 10 },
  filaGrid: { gap: 10 },
  tarjeta: {
    flex: 1,
    backgroundColor: '#f8f8f8',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 6,
  },
  miniatura: { width: 90, height: 90, borderRadius: 8 },
  // 9:16 (0.5625), igual que las miniaturas verticales de catalogo-fondos.json v2.
  miniaturaFondo: { width: 90, aspectRatio: 9 / 16, borderRadius: 8 },
  nombreTarjeta: { fontSize: 13, fontWeight: '600', color: '#333' },
  estadoTarjeta: { fontSize: 12, color: '#666' },
  estadoEquipado: { color: '#5E6A3B', fontWeight: '700' },
  vacio: { textAlign: 'center', color: '#999', marginTop: 30, width: '100%' },
  fondoHoja: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  hoja: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, alignItems: 'center', gap: 10 },
  imagenGrande: { width: 160, height: 160, borderRadius: 12 },
  imagenGrandeFondo: { width: 160, aspectRatio: 9 / 16, borderRadius: 12 },
  nombreHoja: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  precioHoja: { fontSize: 14, color: '#666' },
  botonesHoja: { flexDirection: 'row', gap: 12, marginTop: 8 },
  filaSlots: { flexDirection: 'row', gap: 8, marginTop: 4 },
  botonSlot: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    minWidth: 80,
  },
  botonSlotElegido: { borderColor: '#5E6A3B', backgroundColor: '#EEF1E4' },
  botonSlotTexto: { fontSize: 13, fontWeight: '600', color: '#333' },
  botonSlotTextoElegido: { color: '#5E6A3B' },
  botonSlotOcupante: { fontSize: 11, color: '#999', maxWidth: 76 },
  botonPrimario: { backgroundColor: '#5E6A3B', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 10 },
  botonPrimarioTexto: { color: '#fff', fontWeight: '700' },
  botonSecundario: { backgroundColor: '#f0f0f0', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 10 },
  botonSecundarioTexto: { color: '#333', fontWeight: '700' },
});
