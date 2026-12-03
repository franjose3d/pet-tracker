import { PetEventType } from '../../domain/entities/PetEvent';

// PetEvent vive en el stack raíz (por encima de las pestañas) para poder
// abrirse desde cualquier pestaña (Perfil, POC 3D...) y volver siempre a la
// pestaña de la que se salió, en vez de forzar el cambio a "Profile".
export type RootStackParamList = {
  Tabs: undefined;
  PetEvent: { type: PetEventType };
};
