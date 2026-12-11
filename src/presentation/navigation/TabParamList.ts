import { PruebaTienda } from '../utils/catalogoTienda';

export type TabParamList = {
  Profile: undefined;
  Walk: undefined;
  // "prueba": lo que TiendaScreen manda al volver tras pulsar "Probar" (ver
  // catalogoTienda.PruebaTienda); Scene3DPocScreen lo aplica de forma
  // provisional (sin guardar) y lo limpia de los params en cuanto lo lee.
  Scene3DPoc: { prueba?: PruebaTienda } | undefined;
};
