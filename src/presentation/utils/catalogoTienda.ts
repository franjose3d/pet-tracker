// Catálogos de la tienda (piezas, texturas y colores) y sus requires estáticos.
// Módulo compartido entre Scene3DPocScreen (aplica lo ya elegido/comprado) y
// TiendaScreen (deja elegir/comprar): ambos deben ver exactamente los mismos
// ids, archivos y miniaturas, así que viven en un solo sitio.

// --- Piezas (camas, muebles, areneros...) ---
export const catalogoPiezas = require('../../../assets/3d/catalogo/catalogo-piezas.json') as {
  version: number;
  extras_nodo: { accion: string; editable: 'color'; cambiable: string; id_pieza: string };
  piezas: {
    id: string;
    tipo: string;
    nombre: string;
    glb: string | null;
    nodos_escena?: string[];
    // null en piezas no teñibles cuyo color viene horneado en la textura
    // (p.ej. las correas: ver tenible más abajo), sin un color de app que
    // pueda servir de "defecto" para Restablecer.
    color_defecto: string | null;
    tenible: boolean;
    precio_puntos: number;
    miniatura: string;
    especie?: 'perro' | 'gato';
    en_escena?: boolean;
    // [ancho, alto, profundo] en metros (glTF, eje Y arriba). Usado para
    // calcular automáticamente cuánto encoger un juguete que no quepa en el
    // radio de su slot (ver ESCALA_POR_PIEZA en Scene3DPocScreen).
    medidas_m?: [number, number, number];
    // Override manual del factor de escala (anula el cálculo automático):
    // para cuando, tras comprobarlo en pantalla, un juguete necesita un
    // ajuste fino que la fórmula genérica no acierta.
    escala?: number;
    // Solo muebles: posición mundial (glTF) de los anclajes Slot_Botiquin/
    // Slot_Cartilla que trae el glb de la pieza, ya calculada (ver
    // contrato-piezas.md sección 4) — el Botiquin/Cartilla de la escena se
    // mueven ahí en vez de a su posición por defecto (ver
    // BOTIQUIN_DEFECTO_GLTF/CARTILLA_DEFECTO_GLTF en Scene3DPocScreen).
    slots_gltf_m?: { botiquin: [number, number, number]; cartilla: [number, number, number] };
    // Solo cuadros: nombre real del material del marco en el glb (p.ej.
    // "cuadro_clasico_mat"). El resto de materiales del glb (Cuadro_panel,
    // donde se pinta el nombre de la mascota, y Tinta_manga) no deben
    // teñirse nunca — ver soloMaterial en entidadesPorGrupo (Scene3DPocScreen).
    material_marco?: string;
  }[];
  categorias: string[];
};

// Juguetes: 3 slots por mascota (Slot_Juguete_1/2/3 en la escena), cada uno
// guardado como un "grupo" más de PersonalizacionGrupo (ver sceneColorStorage),
// igual que "cama"/"mueble"/etc. pero con sufijo de slot. No confundir con el
// "tipo" real del catálogo (siempre "juguete" para los tres).
export type SlotJuguete = 1 | 2 | 3;
export const SLOTS_JUGUETE: readonly SlotJuguete[] = [1, 2, 3];
export function grupoJuguete(slot: SlotJuguete): string {
  return `juguete_${slot}`;
}

// Metro necesita un require() estático por archivo .glb; no se puede construir
// la ruta dinámicamente a partir del JSON. Las piezas con glb:null (las que ya
// vienen en escena-perro.glb) no tienen entrada aquí.
const ARCHIVO_PIEZA: Record<string, number> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  prueba_cama_gato_4: require('../../../assets/3d/catalogo/camas/prueba_cama_gato_4.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  prueba_cama_gato_0_simple: require('../../../assets/3d/catalogo/camas/prueba_cama_gato_0_simple.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_gato_0: require('../../../assets/3d/catalogo/camas/cama_gato_0.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_gato_1: require('../../../assets/3d/catalogo/camas/cama_gato_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_gato_2: require('../../../assets/3d/catalogo/camas/cama_gato_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_gato_3: require('../../../assets/3d/catalogo/camas/cama_gato_3.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_gato_4: require('../../../assets/3d/catalogo/camas/cama_gato_4.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_mixta_0: require('../../../assets/3d/catalogo/camas/cama_mixta_0.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_mixta_1: require('../../../assets/3d/catalogo/camas/cama_mixta_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_mixta_2: require('../../../assets/3d/catalogo/camas/cama_mixta_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_perro_2: require('../../../assets/3d/catalogo/camas/cama_perro_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_perro_3: require('../../../assets/3d/catalogo/camas/cama_perro_3.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_perro_4: require('../../../assets/3d/catalogo/camas/cama_perro_4.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_perro_5: require('../../../assets/3d/catalogo/camas/cama_perro_5.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cama_perro_6: require('../../../assets/3d/catalogo/camas/cama_perro_6.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_hueso_3: require('../../../assets/3d/catalogo/juguetes/juguete_hueso_3.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_hueso_1: require('../../../assets/3d/catalogo/juguetes/juguete_hueso_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_hueso_2: require('../../../assets/3d/catalogo/juguetes/juguete_hueso_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_chancla: require('../../../assets/3d/catalogo/juguetes/juguete_chancla.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_cuerda: require('../../../assets/3d/catalogo/juguetes/juguete_cuerda.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_plato: require('../../../assets/3d/catalogo/juguetes/juguete_plato.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_bolita: require('../../../assets/3d/catalogo/juguetes/juguete_bolita.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_bola: require('../../../assets/3d/catalogo/juguetes/juguete_bola.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_perro: require('../../../assets/3d/catalogo/juguetes/juguete_perro.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_perrito: require('../../../assets/3d/catalogo/juguetes/juguete_perrito.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_oso: require('../../../assets/3d/catalogo/juguetes/juguete_oso.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_rodillo: require('../../../assets/3d/catalogo/juguetes/juguete_rodillo.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_aro: require('../../../assets/3d/catalogo/juguetes/juguete_aro.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_pato: require('../../../assets/3d/catalogo/juguetes/juguete_pato.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_ardilla: require('../../../assets/3d/catalogo/juguetes/juguete_ardilla.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  juguete_patito: require('../../../assets/3d/catalogo/juguetes/juguete_patito.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_clasico: require('../../../assets/3d/catalogo/muebles/mueble_clasico.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_cubo_1: require('../../../assets/3d/catalogo/muebles/mueble_cubo_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_cubo_2: require('../../../assets/3d/catalogo/muebles/mueble_cubo_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_balda_1: require('../../../assets/3d/catalogo/muebles/mueble_balda_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_balda_2: require('../../../assets/3d/catalogo/muebles/mueble_balda_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mueble_balda_3: require('../../../assets/3d/catalogo/muebles/mueble_balda_3.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_bloque: require('../../../assets/3d/catalogo/comederos/comedero_bloque.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_gato_1: require('../../../assets/3d/catalogo/comederos/comedero_gato_1.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_gato_2: require('../../../assets/3d/catalogo/comederos/comedero_gato_2.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_cuencos: require('../../../assets/3d/catalogo/comederos/comedero_cuencos.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_doble: require('../../../assets/3d/catalogo/comederos/comedero_doble.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  comedero_pixel: require('../../../assets/3d/catalogo/comederos/comedero_pixel.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_plana: require('../../../assets/3d/catalogo/correas/correa_plana.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_cuerda: require('../../../assets/3d/catalogo/correas/correa_cuerda.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_retractil: require('../../../assets/3d/catalogo/correas/correa_retractil.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_acolchada: require('../../../assets/3d/catalogo/correas/correa_acolchada.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_cadena: require('../../../assets/3d/catalogo/correas/correa_cadena.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  correa_huellas: require('../../../assets/3d/catalogo/correas/correa_huellas.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_cubierto: require('../../../assets/3d/catalogo/areneros/arenero_cubierto.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_capota: require('../../../assets/3d/catalogo/areneros/arenero_capota.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_hexagonal: require('../../../assets/3d/catalogo/areneros/arenero_hexagonal.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_piedra: require('../../../assets/3d/catalogo/areneros/arenero_piedra.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_tablas: require('../../../assets/3d/catalogo/areneros/arenero_tablas.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  arenero_roca: require('../../../assets/3d/catalogo/areneros/arenero_roca.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_clasico: require('../../../assets/3d/catalogo/cuadros/cuadro_clasico.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_redondeado: require('../../../assets/3d/catalogo/cuadros/cuadro_redondeado.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_huellas: require('../../../assets/3d/catalogo/cuadros/cuadro_huellas.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_hueso: require('../../../assets/3d/catalogo/cuadros/cuadro_hueso.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_ornamentado: require('../../../assets/3d/catalogo/cuadros/cuadro_ornamentado.glb'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cuadro_pixel: require('../../../assets/3d/catalogo/cuadros/cuadro_pixel.glb'),
};
export { ARCHIVO_PIEZA };

export const PIEZA_POR_ID: Record<string, (typeof catalogoPiezas.piezas)[number]> = Object.fromEntries(
  catalogoPiezas.piezas.map((p) => [p.id, p])
);

// tipo -> nodos de la escena que ocupa su pieza por defecto (la que ya trae
// escena-perro.glb, con glb:null y en_escena:true). Sirve para saber qué
// nodos ocultar/restaurar cuando hay una pieza de catálogo activa para ese tipo.
export const NODOS_ESCENA_POR_TIPO: Record<string, string[]> = Object.fromEntries(
  catalogoPiezas.piezas.filter((p) => p.en_escena && p.nodos_escena != null).map((p) => [p.tipo, p.nodos_escena as string[]])
);

// tipo -> grupo de color que gobierna su nodo en la escena (ver
// escena-perro.json: grupo_color de Mueble_Lateral, o el propio nombre del
// nodo para el resto). No hay entrada para "juguete" (todavía sin nodo propio).
export const GRUPO_COLOR_POR_TIPO: Record<string, string> = {
  cama: 'Cama',
  mueble: 'Mueble',
  moqueta: 'Alfombra',
  arenero: 'Arenero',
  comedero: 'Plato',
  correa: 'Correa',
  cuadro: 'Cuadro',
};

// --- Texturas (paredes, alfombra) ---
export const catalogoTexturas = require('../../../assets/3d/texturas/catalogo.json') as {
  version: number;
  grupos: Record<string, { materiales: string[]; textura_defecto: string }>;
  texturas: {
    id: string;
    nombre: string;
    archivo: string;
    grupos: string[];
    tipo: 'tenible' | 'color_propio';
    color_defecto: 'material' | [number, number, number, number];
    precio_puntos: number;
    en_app: boolean;
    miniatura: string;
  }[];
};

// Metro necesita un require() estático por archivo; si se añade una textura
// nueva al catálogo (con en_app:true), su archivo también hay que añadirlo aquí.
// Carpeta "manga" (ver escena-perro-manga.json): única escena de la app.
const ARCHIVO_TEXTURA: Record<string, number> = {
  'liso.png': require('../../../assets/3d/texturas-manga/liso.png'),
  'papel.jpg': require('../../../assets/3d/texturas-manga/papel.jpg'),
  'huesos.jpg': require('../../../assets/3d/texturas-manga/huesos.jpg'),
  'animales.jpg': require('../../../assets/3d/texturas-manga/animales.jpg'),
  'tienda/perros_acuarela.jpg': require('../../../assets/3d/texturas-manga/tienda/perros_acuarela.jpg'),
  'tienda/mar_azul.jpg': require('../../../assets/3d/texturas-manga/tienda/mar_azul.jpg'),
  'tienda/mar_claro.jpg': require('../../../assets/3d/texturas-manga/tienda/mar_claro.jpg'),
  'tienda/gatos_acuarela.jpg': require('../../../assets/3d/texturas-manga/tienda/gatos_acuarela.jpg'),
  'tienda/gatos_planos.jpg': require('../../../assets/3d/texturas-manga/tienda/gatos_planos.jpg'),
  'tienda/bosque_verde.jpg': require('../../../assets/3d/texturas-manga/tienda/bosque_verde.jpg'),
  'tienda/bosque_claro.jpg': require('../../../assets/3d/texturas-manga/tienda/bosque_claro.jpg'),
  'tienda/campamento.jpg': require('../../../assets/3d/texturas-manga/tienda/campamento.jpg'),
  'tienda/safari.jpg': require('../../../assets/3d/texturas-manga/tienda/safari.jpg'),
  'tienda/selva.jpg': require('../../../assets/3d/texturas-manga/tienda/selva.jpg'),
  'tienda/desierto.jpg': require('../../../assets/3d/texturas-manga/tienda/desierto.jpg'),
  'tienda/nubes.jpg': require('../../../assets/3d/texturas-manga/tienda/nubes.jpg'),
  'tienda/estrellas.jpg': require('../../../assets/3d/texturas-manga/tienda/estrellas.jpg'),
  'tienda/moqueta_safari.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_safari.jpg'),
  'tienda/moqueta_bosque.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_bosque.jpg'),
  'tienda/moqueta_delfines.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_delfines.jpg'),
  'tienda/moqueta_huesos_huellas.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_huesos_huellas.jpg'),
  'tienda/moqueta_gatos_caras.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_gatos_caras.jpg'),
  'tienda/moqueta_espinas.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_espinas.jpg'),
  'tienda/moqueta_gatos.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_gatos.jpg'),
  'tienda/moqueta_mascotas.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_mascotas.jpg'),
  'tienda/moqueta_casetas.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_casetas.jpg'),
  'tienda/moqueta_huesos_corazones.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_huesos_corazones.jpg'),
  'tienda/moqueta_cachorros.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_cachorros.jpg'),
  'tienda/moqueta_huesos_sueltos.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_huesos_sueltos.jpg'),
  'tienda/moqueta_collares.jpg': require('../../../assets/3d/texturas-manga/tienda/moqueta_collares.jpg'),
};
// Solo las texturas en_app:true tienen archivo copiado/registrado arriba.
export const ARCHIVO_POR_TEXTURA_ID: Record<string, number> = Object.fromEntries(
  catalogoTexturas.texturas.filter((t) => t.en_app).map((t) => [t.id, ARCHIVO_TEXTURA[t.archivo]])
);
export const TEXTURA_POR_ID: Record<string, (typeof catalogoTexturas.texturas)[number]> = Object.fromEntries(
  catalogoTexturas.texturas.map((t) => [t.id, t])
);
export function archivoPorTexturaId(id: string): number {
  return ARCHIVO_POR_TEXTURA_ID[id];
}

// --- Fondos de la escena (categoría "fondos" de la Tienda) ---
// assets/temas-fondo/ vive fuera de assets/3d/ a propósito (son fondos de la
// escena entera, no piezas/texturas/colores de un objeto). "gris" es el fondo
// por defecto (Skybox gris de antes): archivo/miniatura null, precio 0, no
// necesita require().
export const catalogoFondos = require('../../../assets/temas-fondo/catalogo-fondos.json') as {
  version: number;
  fondos: {
    id: string;
    nombre: string;
    archivo: string | null;
    color?: string;
    miniatura: string | null;
    precio_puntos: number;
    tamano_px?: [number, number];
  }[];
};

// Metro necesita un require() estático por archivo; si se añade un fondo
// nuevo al catálogo, su archivo (y miniatura, más abajo) también hay que
// añadirlos aquí a mano. Imágenes JPG verticales 756x1344 (ver catalogo-fondos.json v2).
const ARCHIVO_FONDO: Record<string, number> = {
  playa_costa_anime: require('../../../assets/temas-fondo/playa_costa_anime.jpg'),
  estacion_tren_rural: require('../../../assets/temas-fondo/estacion_tren_rural.jpg'),
  camino_bambu: require('../../../assets/temas-fondo/camino_bambu.jpg'),
  neon_nocturno: require('../../../assets/temas-fondo/neon_nocturno.jpg'),
  biblioteca_cafe_manga: require('../../../assets/temas-fondo/biblioteca_cafe_manga.jpg'),
  rio_puente_piedra: require('../../../assets/temas-fondo/rio_puente_piedra.jpg'),
  fantasia_flotante: require('../../../assets/temas-fondo/fantasia_flotante.jpg'),
  atardecer_tokio: require('../../../assets/temas-fondo/atardecer_tokio.jpg'),
  bosque_encantado: require('../../../assets/temas-fondo/bosque_encantado.jpg'),
  parque_mascotas: require('../../../assets/temas-fondo/parque_mascotas.jpg'),
  tramas_manga_iconos: require('../../../assets/temas-fondo/tramas_manga_iconos.jpg'),
  jardin_japones_zen: require('../../../assets/temas-fondo/jardin_japones_zen.jpg'),
  colinas_cielo_ghibli: require('../../../assets/temas-fondo/colinas_cielo_ghibli.jpg'),
  salon_casa_manga: require('../../../assets/temas-fondo/salon_casa_manga.jpg'),
};
/** null para "gris" (o cualquier id sin archivo propio, p.ej. uno retirado del catálogo como azotea_urbana/noche_estrellada): se pinta con un color liso, no una imagen. */
export function archivoPorFondoId(id: string): number | null {
  return ARCHIVO_FONDO[id] ?? null;
}

const MINIATURA_FONDO_POR_RUTA: Record<string, number> = {
  'miniaturas/playa_costa_anime.jpg': require('../../../assets/temas-fondo/miniaturas/playa_costa_anime.jpg'),
  'miniaturas/estacion_tren_rural.jpg': require('../../../assets/temas-fondo/miniaturas/estacion_tren_rural.jpg'),
  'miniaturas/camino_bambu.jpg': require('../../../assets/temas-fondo/miniaturas/camino_bambu.jpg'),
  'miniaturas/neon_nocturno.jpg': require('../../../assets/temas-fondo/miniaturas/neon_nocturno.jpg'),
  'miniaturas/biblioteca_cafe_manga.jpg': require('../../../assets/temas-fondo/miniaturas/biblioteca_cafe_manga.jpg'),
  'miniaturas/rio_puente_piedra.jpg': require('../../../assets/temas-fondo/miniaturas/rio_puente_piedra.jpg'),
  'miniaturas/fantasia_flotante.jpg': require('../../../assets/temas-fondo/miniaturas/fantasia_flotante.jpg'),
  'miniaturas/atardecer_tokio.jpg': require('../../../assets/temas-fondo/miniaturas/atardecer_tokio.jpg'),
  'miniaturas/bosque_encantado.jpg': require('../../../assets/temas-fondo/miniaturas/bosque_encantado.jpg'),
  'miniaturas/parque_mascotas.jpg': require('../../../assets/temas-fondo/miniaturas/parque_mascotas.jpg'),
  'miniaturas/tramas_manga_iconos.jpg': require('../../../assets/temas-fondo/miniaturas/tramas_manga_iconos.jpg'),
  'miniaturas/jardin_japones_zen.jpg': require('../../../assets/temas-fondo/miniaturas/jardin_japones_zen.jpg'),
  'miniaturas/colinas_cielo_ghibli.jpg': require('../../../assets/temas-fondo/miniaturas/colinas_cielo_ghibli.jpg'),
  'miniaturas/salon_casa_manga.jpg': require('../../../assets/temas-fondo/miniaturas/salon_casa_manga.jpg'),
};
/** Mapa aparte de MINIATURA_POR_RUTA/miniaturaDe (assets/3d/miniaturas/*): las rutas de fondo son relativas a assets/temas-fondo/, otra base. */
export function miniaturaFondoDe(ruta: string | null): number | undefined {
  return ruta != null ? MINIATURA_FONDO_POR_RUTA[ruta] : undefined;
}

export const FONDO_POR_ID: Record<string, (typeof catalogoFondos.fondos)[number]> = Object.fromEntries(
  catalogoFondos.fondos.map((f) => [f.id, f])
);

export const FONDO_DEFECTO = 'gris';

// Un fondo guardado por una mascota puede quedar huérfano si se retira del
// catálogo (p.ej. azotea_urbana/noche_estrellada en la v2 de
// catalogo-fondos.json): cae a FONDO_DEFECTO en vez de romper la pantalla.
export function fondoIdValido(id: string): string {
  return FONDO_POR_ID[id] != null ? id : FONDO_DEFECTO;
}

export function idFondo(id: string): string {
  return `fondo:${id}`;
}

// --- Colores (catálogo de la tienda, independiente de la paleta de Colores) ---
export const catalogoColores = require('../../../assets/3d/catalogo/catalogo-colores.json') as {
  version: number;
  colores: { id: string; nombre: string; hex: string; precio_puntos: number; gratis: boolean }[];
};
export const COLOR_POR_ID: Record<string, (typeof catalogoColores.colores)[number]> = Object.fromEntries(
  catalogoColores.colores.map((c) => [c.id, c])
);

// --- Miniaturas (26 PNG en assets/3d/miniaturas; las rutas "miniatura" de los
// catálogos son relativas a assets/3d/, p.ej. "miniaturas/textura_papel.png").
// Metro necesita un require() estático por archivo.
const MINIATURA_POR_RUTA: Record<string, number> = {
  'miniaturas/arenero_actual.png': require('../../../assets/3d/miniaturas/arenero_actual.png'),
  'miniaturas/cama_actual.png': require('../../../assets/3d/miniaturas/cama_actual.png'),
  'miniaturas/cama_gato_0.png': require('../../../assets/3d/miniaturas/cama_gato_0.png'),
  'miniaturas/cama_gato_1.png': require('../../../assets/3d/miniaturas/cama_gato_1.png'),
  'miniaturas/cama_gato_2.png': require('../../../assets/3d/miniaturas/cama_gato_2.png'),
  'miniaturas/cama_gato_3.png': require('../../../assets/3d/miniaturas/cama_gato_3.png'),
  'miniaturas/cama_gato_4.png': require('../../../assets/3d/miniaturas/cama_gato_4.png'),
  'miniaturas/cama_mixta_0.png': require('../../../assets/3d/miniaturas/cama_mixta_0.png'),
  'miniaturas/cama_mixta_1.png': require('../../../assets/3d/miniaturas/cama_mixta_1.png'),
  'miniaturas/cama_mixta_2.png': require('../../../assets/3d/miniaturas/cama_mixta_2.png'),
  'miniaturas/cama_perro_2.png': require('../../../assets/3d/miniaturas/cama_perro_2.png'),
  'miniaturas/cama_perro_3.png': require('../../../assets/3d/miniaturas/cama_perro_3.png'),
  'miniaturas/cama_perro_4.png': require('../../../assets/3d/miniaturas/cama_perro_4.png'),
  'miniaturas/cama_perro_5.png': require('../../../assets/3d/miniaturas/cama_perro_5.png'),
  'miniaturas/cama_perro_6.png': require('../../../assets/3d/miniaturas/cama_perro_6.png'),
  'miniaturas/correa_actual.png': require('../../../assets/3d/miniaturas/correa_actual.png'),
  'miniaturas/juguete_hueso_3.png': require('../../../assets/3d/miniaturas/juguete_hueso_3.png'),
  'miniaturas/juguete_hueso_1.png': require('../../../assets/3d/miniaturas/juguete_hueso_1.png'),
  'miniaturas/juguete_hueso_2.png': require('../../../assets/3d/miniaturas/juguete_hueso_2.png'),
  'miniaturas/juguete_chancla.png': require('../../../assets/3d/miniaturas/juguete_chancla.png'),
  'miniaturas/juguete_cuerda.png': require('../../../assets/3d/miniaturas/juguete_cuerda.png'),
  'miniaturas/juguete_plato.png': require('../../../assets/3d/miniaturas/juguete_plato.png'),
  'miniaturas/juguete_bolita.png': require('../../../assets/3d/miniaturas/juguete_bolita.png'),
  'miniaturas/juguete_bola.png': require('../../../assets/3d/miniaturas/juguete_bola.png'),
  'miniaturas/juguete_perro.png': require('../../../assets/3d/miniaturas/juguete_perro.png'),
  'miniaturas/juguete_perrito.png': require('../../../assets/3d/miniaturas/juguete_perrito.png'),
  'miniaturas/juguete_oso.png': require('../../../assets/3d/miniaturas/juguete_oso.png'),
  'miniaturas/juguete_rodillo.png': require('../../../assets/3d/miniaturas/juguete_rodillo.png'),
  'miniaturas/juguete_aro.png': require('../../../assets/3d/miniaturas/juguete_aro.png'),
  'miniaturas/juguete_pato.png': require('../../../assets/3d/miniaturas/juguete_pato.png'),
  'miniaturas/juguete_ardilla.png': require('../../../assets/3d/miniaturas/juguete_ardilla.png'),
  'miniaturas/juguete_patito.png': require('../../../assets/3d/miniaturas/juguete_patito.png'),
  'miniaturas/cuadro_actual.png': require('../../../assets/3d/miniaturas/cuadro_actual.png'),
  'miniaturas/moqueta_huesos.png': require('../../../assets/3d/miniaturas/moqueta_huesos.png'),
  'miniaturas/mueble_actual.png': require('../../../assets/3d/miniaturas/mueble_actual.png'),
  'miniaturas/plato_actual.png': require('../../../assets/3d/miniaturas/plato_actual.png'),
  'miniaturas/prueba_cama_gato_0_simple.png': require('../../../assets/3d/miniaturas/prueba_cama_gato_0_simple.png'),
  'miniaturas/prueba_cama_gato_4.png': require('../../../assets/3d/miniaturas/prueba_cama_gato_4.png'),
  'miniaturas/textura_animales.png': require('../../../assets/3d/miniaturas/textura_animales.png'),
  'miniaturas/textura_bosque_claro.png': require('../../../assets/3d/miniaturas/textura_bosque_claro.png'),
  'miniaturas/textura_bosque_verde.png': require('../../../assets/3d/miniaturas/textura_bosque_verde.png'),
  'miniaturas/textura_campamento.png': require('../../../assets/3d/miniaturas/textura_campamento.png'),
  'miniaturas/textura_desierto.png': require('../../../assets/3d/miniaturas/textura_desierto.png'),
  'miniaturas/textura_estrellas.png': require('../../../assets/3d/miniaturas/textura_estrellas.png'),
  'miniaturas/textura_gatos_acuarela.png': require('../../../assets/3d/miniaturas/textura_gatos_acuarela.png'),
  'miniaturas/textura_gatos_planos.png': require('../../../assets/3d/miniaturas/textura_gatos_planos.png'),
  'miniaturas/textura_huesos.png': require('../../../assets/3d/miniaturas/textura_huesos.png'),
  'miniaturas/textura_liso.png': require('../../../assets/3d/miniaturas/textura_liso.png'),
  'miniaturas/textura_mar_azul.png': require('../../../assets/3d/miniaturas/textura_mar_azul.png'),
  'miniaturas/textura_mar_claro.png': require('../../../assets/3d/miniaturas/textura_mar_claro.png'),
  'miniaturas/textura_nubes.png': require('../../../assets/3d/miniaturas/textura_nubes.png'),
  'miniaturas/textura_papel.png': require('../../../assets/3d/miniaturas/textura_papel.png'),
  'miniaturas/textura_perros_acuarela.png': require('../../../assets/3d/miniaturas/textura_perros_acuarela.png'),
  'miniaturas/textura_safari.png': require('../../../assets/3d/miniaturas/textura_safari.png'),
  'miniaturas/textura_selva.png': require('../../../assets/3d/miniaturas/textura_selva.png'),
  'miniaturas/mueble_clasico.png': require('../../../assets/3d/miniaturas/mueble_clasico.png'),
  'miniaturas/mueble_cubo_1.png': require('../../../assets/3d/miniaturas/mueble_cubo_1.png'),
  'miniaturas/mueble_cubo_2.png': require('../../../assets/3d/miniaturas/mueble_cubo_2.png'),
  'miniaturas/mueble_balda_1.png': require('../../../assets/3d/miniaturas/mueble_balda_1.png'),
  'miniaturas/mueble_balda_2.png': require('../../../assets/3d/miniaturas/mueble_balda_2.png'),
  'miniaturas/mueble_balda_3.png': require('../../../assets/3d/miniaturas/mueble_balda_3.png'),
  'miniaturas/comedero_bloque.png': require('../../../assets/3d/miniaturas/comedero_bloque.png'),
  'miniaturas/comedero_gato_1.png': require('../../../assets/3d/miniaturas/comedero_gato_1.png'),
  'miniaturas/comedero_gato_2.png': require('../../../assets/3d/miniaturas/comedero_gato_2.png'),
  'miniaturas/comedero_cuencos.png': require('../../../assets/3d/miniaturas/comedero_cuencos.png'),
  'miniaturas/comedero_doble.png': require('../../../assets/3d/miniaturas/comedero_doble.png'),
  'miniaturas/comedero_pixel.png': require('../../../assets/3d/miniaturas/comedero_pixel.png'),
  'miniaturas/correa_plana.png': require('../../../assets/3d/miniaturas/correa_plana.png'),
  'miniaturas/correa_cuerda.png': require('../../../assets/3d/miniaturas/correa_cuerda.png'),
  'miniaturas/correa_retractil.png': require('../../../assets/3d/miniaturas/correa_retractil.png'),
  'miniaturas/correa_acolchada.png': require('../../../assets/3d/miniaturas/correa_acolchada.png'),
  'miniaturas/correa_cadena.png': require('../../../assets/3d/miniaturas/correa_cadena.png'),
  'miniaturas/correa_huellas.png': require('../../../assets/3d/miniaturas/correa_huellas.png'),
  'miniaturas/arenero_cubierto.png': require('../../../assets/3d/miniaturas/arenero_cubierto.png'),
  'miniaturas/arenero_capota.png': require('../../../assets/3d/miniaturas/arenero_capota.png'),
  'miniaturas/arenero_hexagonal.png': require('../../../assets/3d/miniaturas/arenero_hexagonal.png'),
  'miniaturas/arenero_piedra.png': require('../../../assets/3d/miniaturas/arenero_piedra.png'),
  'miniaturas/arenero_tablas.png': require('../../../assets/3d/miniaturas/arenero_tablas.png'),
  'miniaturas/arenero_roca.png': require('../../../assets/3d/miniaturas/arenero_roca.png'),
  'miniaturas/cuadro_clasico.png': require('../../../assets/3d/miniaturas/cuadro_clasico.png'),
  'miniaturas/cuadro_redondeado.png': require('../../../assets/3d/miniaturas/cuadro_redondeado.png'),
  'miniaturas/cuadro_huellas.png': require('../../../assets/3d/miniaturas/cuadro_huellas.png'),
  'miniaturas/cuadro_hueso.png': require('../../../assets/3d/miniaturas/cuadro_hueso.png'),
  'miniaturas/cuadro_ornamentado.png': require('../../../assets/3d/miniaturas/cuadro_ornamentado.png'),
  'miniaturas/cuadro_pixel.png': require('../../../assets/3d/miniaturas/cuadro_pixel.png'),
  'miniaturas/textura_moqueta_safari.png': require('../../../assets/3d/miniaturas/textura_moqueta_safari.png'),
  'miniaturas/textura_moqueta_bosque.png': require('../../../assets/3d/miniaturas/textura_moqueta_bosque.png'),
  'miniaturas/textura_moqueta_delfines.png': require('../../../assets/3d/miniaturas/textura_moqueta_delfines.png'),
  'miniaturas/textura_moqueta_huesos_huellas.png': require('../../../assets/3d/miniaturas/textura_moqueta_huesos_huellas.png'),
  'miniaturas/textura_moqueta_gatos_caras.png': require('../../../assets/3d/miniaturas/textura_moqueta_gatos_caras.png'),
  'miniaturas/textura_moqueta_espinas.png': require('../../../assets/3d/miniaturas/textura_moqueta_espinas.png'),
  'miniaturas/textura_moqueta_gatos.png': require('../../../assets/3d/miniaturas/textura_moqueta_gatos.png'),
  'miniaturas/textura_moqueta_mascotas.png': require('../../../assets/3d/miniaturas/textura_moqueta_mascotas.png'),
  'miniaturas/textura_moqueta_casetas.png': require('../../../assets/3d/miniaturas/textura_moqueta_casetas.png'),
  'miniaturas/textura_moqueta_huesos_corazones.png': require('../../../assets/3d/miniaturas/textura_moqueta_huesos_corazones.png'),
  'miniaturas/textura_moqueta_cachorros.png': require('../../../assets/3d/miniaturas/textura_moqueta_cachorros.png'),
  'miniaturas/textura_moqueta_huesos_sueltos.png': require('../../../assets/3d/miniaturas/textura_moqueta_huesos_sueltos.png'),
  'miniaturas/textura_moqueta_collares.png': require('../../../assets/3d/miniaturas/textura_moqueta_collares.png'),
};
export function miniaturaDe(ruta: string | undefined): number | undefined {
  return ruta != null ? MINIATURA_POR_RUTA[ruta] : undefined;
}

// Conversión sRGB -> lineal SIN la directiva 'worklet': de uso general (a
// nivel de módulo o en la Tienda, fuera de cualquier contexto de worklets). El
// plugin de babel de worklets-core evalúa el cierre de una función 'worklet'
// en cuanto se la llama (ver comentario de babel.config.js); usarla fuera de
// un worklet revienta con "undefined is not a function" (mismo motivo que ya
// rompió el arranque antes, commit "Arregla cierre al arrancar la app").
export function hexALinealFloat4Estatico(hex: string): [number, number, number, number] {
  const limpio = hex.replace('#', '');
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  const canal = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [canal(r), canal(g), canal(b), 1];
}

// id de pieza (con glb propio) -> color por defecto en LINEAL, para que
// "Restablecer" en Colores vuelva al color_defecto de la pieza (no al del
// material de la escena base). Solo tiene entrada para piezas con glb propio:
// las piezas "de escena" (glb:null) usan el color por defecto del material de
// siempre, ya resuelto en escena-perro.json.
export const DEFECTO_LINEAL_POR_PIEZA: Record<string, [number, number, number, number]> = Object.fromEntries(
  catalogoPiezas.piezas
    .filter((p) => p.glb != null && p.color_defecto != null)
    .map((p) => [`${p.id}_mat`, hexALinealFloat4Estatico(p.color_defecto as string)])
);

export const ESPECIE_POR_PET_SPECIES: Record<string, 'perro' | 'gato'> = { dog: 'perro', cat: 'gato' };

// Namespacing de ids para "comprados" (ids de catálogos distintos pueden
// coincidir, p.ej. no hoy pero podrían en el futuro).
export function idPieza(id: string): string {
  return `pieza:${id}`;
}
export function idTextura(id: string): string {
  return `textura:${id}`;
}
export function idColor(id: string): string {
  return `color:${id}`;
}

// Lo que manda TiendaScreen a Scene3DPocScreen al pulsar "Probar": se aplica
// de forma provisional (sin guardar en el almacén) hasta Confirmar/Deshacer.
export interface PruebaTienda {
  itemId: string; // con namespace (ver idPieza/idTextura/idColor), para comprarItemTienda
  precioPuntos: number;
  tipoAplicacion: 'color' | 'textura' | 'pieza' | 'fondo';
  grupo: string; // grupo de color/textura, o tipo de la pieza
  valor: string; // hex (color), id de textura, o id de pieza
}
