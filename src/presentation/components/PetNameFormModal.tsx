import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ThemeColors, useTheme } from '../context/ThemeContext';

export interface PetNameFormValues {
  name: string;
  colorNombre: string;
}

interface Props {
  visible: boolean;
  initialName: string;
  initialColor: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (values: PetNameFormValues) => void;
}

// Paleta cerrada tomada de assets/3d/escena-perro.json -> nombre_mascota.paleta_colores_sugerida
// (colores que se ven bien sobre el panel crema del cartel; sin blanco ni selector libre).
const PALETA_COLORES = [
  '#333333',
  '#5E6A3B',
  '#8B4A2B',
  '#2F5D8A',
  '#B23A48',
  '#6B4C9A',
  '#E0A100',
  '#E07A1F',
];
const MAX_CARACTERES = 12;
const PANEL_CREMA = '#EDE6D1';

export const PetNameFormModal: React.FC<Props> = ({
  visible,
  initialName,
  initialColor,
  isSubmitting,
  onClose,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState(initialName);
  const [colorNombre, setColorNombre] = useState(initialColor);

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setColorNombre(initialColor);
  }, [visible, initialName, initialColor]);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.content}>
            <Text style={styles.title}>🖼️ Cuadro con el nombre</Text>

            <Text style={styles.label}>Nombre:</Text>
            <TextInput
              style={styles.nameInput}
              value={name}
              onChangeText={setName}
              maxLength={MAX_CARACTERES}
              placeholder="Nombre de la mascota"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.label}>Color del texto:</Text>
            <View style={styles.paletteRow}>
              {PALETA_COLORES.map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatch,
                    { backgroundColor: hex },
                    colorNombre === hex && styles.swatchSelected,
                  ]}
                  onPress={() => setColorNombre(hex)}
                />
              ))}
            </View>

            <Text style={styles.label}>Vista previa:</Text>
            <View style={styles.preview}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.previewText, { color: colorNombre }]}
              >
                {name || 'Nombre'}
              </Text>
            </View>

            <View style={styles.buttons}>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  (isSubmitting || !name.trim()) && styles.saveBtnDisabled,
                ]}
                onPress={() => onSubmit({ name: name.trim(), colorNombre })}
                disabled={isSubmitting || !name.trim()}
              >
                <Text style={styles.saveText}>
                  {isSubmitting ? 'Guardando...' : 'Guardar'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.overlay },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    content: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 20,
      width: '100%',
      elevation: 5,
    },
    title: {
      fontSize: 20,
      fontWeight: 'bold',
      marginBottom: 15,
      textAlign: 'center',
      color: colors.text,
    },
    label: {
      fontSize: 14,
      fontWeight: 'bold',
      marginTop: 12,
      marginBottom: 8,
      color: colors.textMuted,
    },
    nameInput: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 16,
      color: colors.text,
    },
    paletteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    swatch: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchSelected: { borderColor: colors.text },
    preview: {
      backgroundColor: PANEL_CREMA,
      borderRadius: 8,
      padding: 16,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 60,
    },
    previewText: { fontSize: 28, fontWeight: 'bold' },
    buttons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 25 },
    cancelBtn: {
      padding: 12,
      borderRadius: 8,
      backgroundColor: colors.surfaceAlt,
      flex: 1,
      marginRight: 10,
      alignItems: 'center',
    },
    cancelText: { color: colors.textMuted, fontWeight: 'bold' },
    saveBtn: {
      padding: 12,
      borderRadius: 8,
      backgroundColor: colors.primary,
      flex: 1,
      alignItems: 'center',
    },
    saveBtnDisabled: { opacity: 0.6 },
    saveText: { color: colors.white, fontWeight: 'bold' },
  });
