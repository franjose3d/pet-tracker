import { File, Paths } from 'expo-file-system';
import { ImageFormat, Skia, matchFont } from '@shopify/react-native-skia';

// Textura del panel del Cuadro (ver escena-perro.json: nombre_mascota.textura).
// Relación 1024x546 = 0.30m x 0.16m; se pinta una vez por nombre/color, nunca
// por fotograma (ver Scene3DPocScreen). El origen de la imagen es arriba-
// izquierda y el exportador confirma que así se ve derecha en el panel, sin
// necesidad de invertir ejes.
const ANCHO_PX = 1024;
const ALTO_PX = 546;
const MARGEN_PX = 48;
const FONDO = '#EDE6D1';
const FONT_SIZE_MAX = 300;
const FONT_SIZE_MIN = 24;
const MAX_CARACTERES = 12;
// 'System' no es una familia real en el FontMgr de Skia en Android (es una
// convención de RN/iOS); matchFamilyStyle('System', ...) no encontraba nada
// y el texto se dibujaba sin glifos, sin avisar. 'sans-serif' sí es una
// familia real del sistema en Android.
const FAMILIA_FUENTE = 'sans-serif';

let contadorArchivos = 0;

/**
 * Dibuja el nombre de la mascota en una imagen y la escribe en la caché local.
 * Devuelve el `File` escrito (su `.uri` sirve para `useBuffer`); quien lo
 * llame es responsable de borrarlo cuando ya no haga falta.
 */
export function pintarPanelNombre(nombre: string, colorHex: string): File {
  const surface = Skia.Surface.Make(ANCHO_PX, ALTO_PX);
  if (surface == null) {
    throw new Error('No se pudo crear la superficie de Skia para el panel del nombre');
  }
  const canvas = surface.getCanvas();
  canvas.drawColor(Skia.Color(FONDO));

  const texto = (nombre ?? '').trim().slice(0, MAX_CARACTERES) || ' ';
  const anchoDisponible = ANCHO_PX - MARGEN_PX * 2;

  let fontSize = FONT_SIZE_MAX;
  let font = matchFont({ fontFamily: FAMILIA_FUENTE, fontWeight: 'bold', fontSize });
  let anchoTexto = font.measureText(texto).width;
  if (anchoTexto > anchoDisponible) {
    fontSize = Math.max(FONT_SIZE_MIN, fontSize * (anchoDisponible / anchoTexto));
    font = matchFont({ fontFamily: FAMILIA_FUENTE, fontWeight: 'bold', fontSize });
    anchoTexto = font.measureText(texto).width;
  }

  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(colorHex));

  const metrics = font.getMetrics();
  const alturaTexto = metrics.descent - metrics.ascent;
  const x = (ANCHO_PX - anchoTexto) / 2;
  const baselineY = (ALTO_PX - alturaTexto) / 2 - metrics.ascent;

  canvas.drawText(texto, x, baselineY, paint, font);

  const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat.PNG);
  contadorArchivos += 1;
  const archivo = new File(Paths.cache, `panel-nombre-${Date.now()}-${contadorArchivos}.png`);
  archivo.create();
  archivo.writeSync(bytes);
  return archivo;
}
