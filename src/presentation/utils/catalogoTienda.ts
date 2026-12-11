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
    color_defecto: string;
    tenible: boolean;
    precio_puntos: number;
    miniatura: string;
    especie?: 'perro' | 'gato';
    en_escena?: boolean;
  }[];
  categorias: string[];
};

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
    .filter((p) => p.glb != null)
    .map((p) => [`${p.id}_mat`, hexALinealFloat4Estatico(p.color_defecto)])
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
  tipoAplicacion: 'color' | 'textura' | 'pieza';
  grupo: string; // grupo de color/textura, o tipo de la pieza
  valor: string; // hex (color), id de textura, o id de pieza
}
