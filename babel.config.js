module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // El plugin de worklets-core workletiza cualquier función con la
    // directiva "worklet" que encuentre, también dentro de node_modules.
    // @shopify/react-native-skia usa esa misma directiva en funciones
    // pensadas para el compilador de Reanimated (que no tenemos instalado);
    // al workletizarlas, el plugin evalúa su cierre de inmediato y eso
    // dispara el proxy perezoso de Reanimated de Skia en cuanto se carga
    // el bundle, antes de que la app llegue a usarlo ("react-native-reanimated
    // is not installed"). Excluimos solo ese paquete; react-native-filament
    // sigue necesitando el plugin para sus propios worklets.
    overrides: [
      {
        // Función en vez de RegExp/string: Expo calcula la clave de caché
        // con loadPartialConfigSync sin pasar filename, y Babel rechaza un
        // patrón string/RegExp en exclude/include cuando no hay filename.
        exclude: (filename) =>
          !!filename && /node_modules[\\/]@shopify[\\/]react-native-skia/.test(filename),
        plugins: ['react-native-worklets-core/plugin'],
      },
    ],
  };
};
