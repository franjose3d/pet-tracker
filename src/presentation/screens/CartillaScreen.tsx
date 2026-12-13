import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  Image,
  Alert,
  ScrollView,
  Share,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDependencies } from '../context/DependencyContext';
import { useActivePet } from '../context/ActivePetContext';
import { Dropping, PoopConsistency } from '../../domain/entities/Dropping';
import { WeightEntry } from '../../domain/entities/WeightEntry';
import { ClinicalMetricsChart } from '../components/ClinicalMetricsChart';
import { ClinicalMetrics } from '../../application/use-cases/GetClinicalMetricsUseCase';
import { WeightChart } from '../components/WeightChart';
import { PetHistoryModal } from '../components/PetHistoryModal';
import { ThemeColors, useTheme } from '../context/ThemeContext';
import { RootStackParamList } from '../navigation/RootStackParamList';

// Cartilla: réplica de las secciones de salud de ProfileScreen (estadísticas
// semanales, gráficas clínicas, evolución de peso, historial clínico), para
// abrirse al tocar la cartilla del veterinario en la escena 3D. Misma lógica
// de carga/cálculo que ProfileScreen, sin reescribirla. Se queda fuera, a
// propósito, lo que en ProfileScreen es gestión de mascotas/app (el carrusel
// "Mis Mascotas", añadir mascota, ajustes): aquí la mascota activa y su
// cambio ya los decide la escena 3D (swipe), no esta pantalla. Y se quitan
// los 4 botones de registro rápido: comida/medicina/deposiciones se registran
// desde los objetos de la escena 3D, y el peso desde la báscula (accion
// "peso" en Scene3DPocScreen), no desde un botón de esta pantalla.
type MetricsRangeDays = 7 | 30;

type Props = NativeStackScreenProps<RootStackParamList, 'Cartilla'>;

export const CartillaScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    droppingRepository,
    getPetWeightHistoryUseCase,
    getClinicalMetricsUseCase,
    getPetEventsUseCase,
    getPetWalksUseCase,
  } = useDependencies();
  const { activePet: selectedPet } = useActivePet();

  const [history, setHistory] = useState<Dropping[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [clinicalMetrics, setClinicalMetrics] = useState<ClinicalMetrics | null>(
    null,
  );
  const [metricsRangeDays, setMetricsRangeDays] =
    useState<MetricsRangeDays>(30);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(true);

  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);
  const [weightHistory, setWeightHistory] = useState<WeightEntry[]>([]);
  const [isLoadingWeight, setIsLoadingWeight] = useState(true);

  const loadHistory = async (petId: string) => {
    setIsLoadingHistory(true);
    try {
      const droppings = await droppingRepository.findByPetId(petId);
      setHistory(droppings.reverse());
    } catch (error) {
      console.error('Error al cargar el historial clínico:', error);
      Alert.alert(
        'No se pudo cargar el historial',
        'Ocurrió un problema al leer la información guardada. Inténtalo de nuevo.',
      );
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const loadMetrics = async (petId: string, days: MetricsRangeDays) => {
    setIsLoadingMetrics(true);
    try {
      const metrics = await getClinicalMetricsUseCase.execute(petId, days);
      setClinicalMetrics(metrics);
    } catch (error) {
      console.error('Error al cargar las métricas clínicas:', error);
      setClinicalMetrics(null);
    } finally {
      setIsLoadingMetrics(false);
    }
  };

  const loadWeightHistory = async (petId: string) => {
    setIsLoadingWeight(true);
    try {
      const entries = await getPetWeightHistoryUseCase.execute(petId);
      setWeightHistory(entries);
    } catch (error) {
      console.error('Error al cargar el historial de peso:', error);
      setWeightHistory([]);
    } finally {
      setIsLoadingWeight(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      if (selectedPet) {
        loadHistory(selectedPet.id);
        loadMetrics(selectedPet.id, metricsRangeDays);
        loadWeightHistory(selectedPet.id);
      } else {
        setHistory([]);
        setIsLoadingHistory(false);
        setClinicalMetrics(null);
        setIsLoadingMetrics(false);
        setWeightHistory([]);
        setIsLoadingWeight(false);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedPet?.id]),
  );

  const handleChangeMetricsRange = (days: MetricsRangeDays) => {
    setMetricsRangeDays(days);
    if (selectedPet) {
      loadMetrics(selectedPet.id, days);
    }
  };

  const formatConsistency = (c?: string) => {
    switch (c) {
      case 'hard':
        return '🪨 Dura';
      case 'soft':
        return '🍦 Blanda';
      case 'diarrhea':
        return '🌊 Diarrea';
      default:
        return '👍 Normal';
    }
  };

  const hexToRgb = (hex: string) => {
    let cleanHex = hex.replace('#', '');
    if (cleanHex.length === 3) {
      cleanHex = cleanHex
        .split('')
        .map((char) => char + char)
        .join('');
    }
    const bigint = parseInt(cleanHex, 16);
    if (isNaN(bigint)) return { r: 109, g: 76, b: 65 };
    return {
      r: (bigint >> 16) & 255,
      g: (bigint >> 8) & 255,
      b: bigint & 255,
    };
  };

  const COLOR_MAP = [
    { name: 'Marrón', hex: '#6D4C41' },
    { name: 'Marrón claro', hex: '#A1887F' },
    { name: 'Marrón verdoso', hex: '#8D7736' },
    { name: 'Verde amarillento', hex: '#93A535' },
    { name: 'Amarillento', hex: '#FBC02D' },
    { name: 'Verdoso', hex: '#388E3C' },
    { name: 'Verde oscuro', hex: '#1B5E20' },
    { name: 'Oscuro / Negro', hex: '#212121' },
  ];

  const getColorLabel = (colorValue?: string) => {
    if (!colorValue) return 'Marrón';
    const targetRgb = hexToRgb(colorValue);
    let closestName = 'Marrón';
    let minDistance = Infinity;

    for (const ref of COLOR_MAP) {
      const refRgb = hexToRgb(ref.hex);
      const distance = Math.sqrt(
        Math.pow(targetRgb.r - refRgb.r, 2) +
          Math.pow(targetRgb.g - refRgb.g, 2) +
          Math.pow(targetRgb.b - refRgb.b, 2),
      );
      if (distance < minDistance) {
        minDistance = distance;
        closestName = ref.name;
      }
    }
    return closestName;
  };

  const weeklyStats = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const counts: Record<PoopConsistency, number> = {
      normal: 0,
      soft: 0,
      hard: 0,
      diarrhea: 0,
    };
    let total = 0;

    for (const dropping of history) {
      if (new Date(dropping.timestamp).getTime() >= sevenDaysAgo) {
        total += 1;
        counts[dropping.consistency || 'normal'] += 1;
      }
    }

    return { total, counts };
  }, [history]);

  const CONSISTENCY_BADGES: {
    key: PoopConsistency;
    label: string;
    emoji: string;
  }[] = [
    { key: 'normal', label: 'Normal', emoji: '👍' },
    { key: 'soft', label: 'Blanda', emoji: '🍦' },
    { key: 'hard', label: 'Dura', emoji: '🪨' },
    { key: 'diarrhea', label: 'Diarrea', emoji: '🌊' },
  ];

  const handleShareVetReport = async () => {
    if (!selectedPet) return;

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentHistory = history.filter(
      (d) => new Date(d.timestamp).getTime() >= thirtyDaysAgo,
    );

    const counts: Record<PoopConsistency, number> = {
      normal: 0,
      soft: 0,
      hard: 0,
      diarrhea: 0,
    };
    recentHistory.forEach((d) => {
      counts[d.consistency || 'normal'] += 1;
    });

    const anomalies = recentHistory.filter(
      (d) => d.consistency === 'diarrhea' || d.consistency === 'hard',
    );

    const lines = [
      `🐾 INFORME CLÍNICO - ${selectedPet.name}`,
      `${selectedPet.breed || 'Sin raza definida'} · ${
        selectedPet.age ? `${selectedPet.age} años` : 'Edad no descrita'
      }`,
      '',
      `Periodo: últimos 30 días`,
      `Total de deposiciones registradas: ${recentHistory.length}`,
      '',
      'Desglose por consistencia:',
      `  👍 Normal: ${counts.normal}`,
      `  🍦 Blanda: ${counts.soft}`,
      `  🪨 Dura: ${counts.hard}`,
      `  🌊 Diarrea: ${counts.diarrhea}`,
      '',
      `Registros anómalos (dura / diarrea): ${anomalies.length}`,
    ];

    if (anomalies.length > 0) {
      anomalies.forEach((d) => {
        lines.push(
          `  - ${new Date(d.timestamp).toLocaleDateString()} ${new Date(
            d.timestamp,
          ).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}: ${formatConsistency(d.consistency)} · Color: ${getColorLabel(
            d.color,
          )}`,
        );
      });
    }

    lines.push('', 'Generado con PetTracker 🐶');

    try {
      await Share.share({
        title: `Informe clínico de ${selectedPet.name}`,
        message: lines.join('\n'),
      });
    } catch (error) {
      Alert.alert('Error', 'No se pudo compartir el informe.');
    }
  };

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleRow}>
          <Ionicons name="document-text-outline" size={17} color={colors.text} />
          <Text style={styles.headerTitle}>Cartilla</Text>
        </View>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 30 },
        ]}
      >
        {!selectedPet ? (
          <View style={styles.emptyState}>
            <Ionicons name="paw-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptyStateText}>No hay ninguna mascota activa.</Text>
          </View>
        ) : (
          <>
            {/* Tarjeta de la Mascota Activa */}
            <View style={styles.profileCard}>
              <TouchableOpacity
                style={styles.avatarWrapper}
                onPress={() => setIsHistoryModalVisible(true)}
              >
                {selectedPet.avatarUri ? (
                  <Image
                    source={{ uri: selectedPet.avatarUri }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Ionicons name="paw" size={26} color={colors.textMuted} />
                  </View>
                )}
              </TouchableOpacity>
              <View style={styles.profileInfo}>
                <Text style={styles.petName}>{selectedPet.name}</Text>
                <Text style={styles.petSubText}>
                  {selectedPet.breed || 'Sin raza definida'} ·{' '}
                  {selectedPet.age
                    ? `${selectedPet.age} años`
                    : 'Edad no descrita'}
                </Text>
              </View>
            </View>

            {/* Sin botones de registro rápido (💩🍖💊⚖️): el peso ya no se
                registra con un botón aquí, sino tocando dos veces la báscula
                de la escena 3D (accion "peso", ver Scene3DPocScreen); los
                datos siguen mostrándose abajo en "Evolución de Peso". */}

            {/* Dashboard de Salud Semanal */}
            <View style={styles.statsCard}>
              <View style={styles.statsTitleRow}>
                <Ionicons name="stats-chart-outline" size={15} color={colors.text} />
                <Text style={styles.statsTitle}>
                  Resumen de los últimos 7 días
                </Text>
              </View>
              <Text style={styles.statsTotal}>
                {weeklyStats.total} deposición(es) esta semana
              </Text>
              <View style={styles.statsRow}>
                {CONSISTENCY_BADGES.map((badge) => (
                  <View key={badge.key} style={styles.statBadge}>
                    <Text style={styles.statBadgeEmoji}>{badge.emoji}</Text>
                    <Text style={styles.statBadgeCount}>
                      {weeklyStats.counts[badge.key]}
                    </Text>
                    <Text style={styles.statBadgeLabel}>{badge.label}</Text>
                  </View>
                ))}
              </View>

              <TouchableOpacity
                style={styles.shareReportBtn}
                onPress={handleShareVetReport}
              >
                <Ionicons name="share-social-outline" size={15} color={colors.white} />
                <Text style={styles.shareReportText}>
                  Compartir Informe Veterinario
                </Text>
              </TouchableOpacity>
            </View>

            {/* Gráficas Clínicas Avanzadas */}
            <View style={styles.statsCard}>
              <View style={styles.metricsHeaderRow}>
                <View style={styles.statsTitleRow}>
                  <Ionicons name="trending-up-outline" size={15} color={colors.text} />
                  <Text style={styles.statsTitle}>Gráficas Clínicas</Text>
                </View>
                <View style={styles.rangeSelector}>
                  {([7, 30] as MetricsRangeDays[]).map((days) => (
                    <TouchableOpacity
                      key={days}
                      style={[
                        styles.rangeChip,
                        metricsRangeDays === days && styles.rangeChipSelected,
                      ]}
                      onPress={() => handleChangeMetricsRange(days)}
                    >
                      <Text
                        style={[
                          styles.rangeChipText,
                          metricsRangeDays === days &&
                            styles.rangeChipTextSelected,
                        ]}
                      >
                        {days}d
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {isLoadingMetrics ? (
                <View style={styles.emptyState}>
                  <ActivityIndicator size="small" color="#4CAF50" />
                </View>
              ) : (
                <ClinicalMetricsChart metrics={clinicalMetrics} />
              )}
            </View>

            {/* Evolución de Peso */}
            <View style={styles.statsCard}>
              <View style={styles.statsTitleRow}>
                <Ionicons name="scale-outline" size={15} color={colors.text} />
                <Text style={styles.statsTitle}>Evolución de Peso</Text>
              </View>

              {isLoadingWeight ? (
                <View style={styles.emptyState}>
                  <ActivityIndicator size="small" color="#4CAF50" />
                </View>
              ) : (
                <WeightChart entries={weightHistory} />
              )}
            </View>

            {/* Historial Clínico de la Mascota Activa */}
            <View style={styles.historyTitleRow}>
              <Ionicons name="document-text-outline" size={16} color={colors.text} />
              <Text style={styles.historyTitle}>
                Historial Clínico de {selectedPet.name} ({history.length})
              </Text>
            </View>

            {isLoadingHistory ? (
              <View style={styles.emptyState}>
                <ActivityIndicator size="small" color="#4CAF50" />
                <Text style={styles.emptyStateText}>Cargando historial...</Text>
              </View>
            ) : history.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons
                  name="paw-outline"
                  size={32}
                  color={colors.textMuted}
                  style={styles.emptyStateIcon}
                />
                <Text style={styles.emptyStateText}>
                  Aún no hay deposiciones registradas para {selectedPet.name}.
                </Text>
              </View>
            ) : (
              <FlatList
                data={history}
                keyExtractor={(item) => item.id}
                style={styles.list}
                scrollEnabled={false}
                renderItem={({ item }) => {
                  const colorHex = item.color || '#6D4C41';
                  const colorLabel = getColorLabel(item.color);

                  return (
                    <View style={styles.historyItem}>
                      <View style={styles.itemContent}>
                        <View style={styles.itemDateRow}>
                          <Ionicons
                            name="calendar-outline"
                            size={13}
                            color={colors.text}
                          />
                          <Text style={styles.itemDate}>
                            {new Date(item.timestamp).toLocaleDateString()} -{' '}
                            {new Date(item.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Text>
                        </View>

                        <View style={styles.detailsRow}>
                          <Text style={styles.detailsText}>
                            Estado: {formatConsistency(item.consistency)} |
                            Color: {colorLabel}
                          </Text>
                          <View
                            style={[
                              styles.colorBox,
                              { backgroundColor: colorHex },
                            ]}
                          />
                        </View>

                        <View style={styles.coordsRow}>
                          {(item.notes || item.location) && (
                            <Ionicons
                              name="location-outline"
                              size={12}
                              color={colors.textMuted}
                            />
                          )}
                          <Text style={styles.coordsText}>
                            {item.notes
                              ? item.notes
                              : item.location
                                ? `GPS: ${item.location.latitude.toFixed(4)}, ${item.location.longitude.toFixed(4)}`
                                : 'Sin ubicación'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.poopBadge}>💩</Text>
                    </View>
                  );
                }}
              />
            )}
          </>
        )}
      </ScrollView>

      {selectedPet && (
        <PetHistoryModal
          visible={isHistoryModalVisible}
          pet={selectedPet}
          getPetEventsUseCase={getPetEventsUseCase}
          droppingRepository={droppingRepository}
          getPetWalksUseCase={getPetWalksUseCase}
          onClose={() => setIsHistoryModalVisible(false)}
        />
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingBottom: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backButton: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    headerTitle: { fontSize: 17, fontWeight: 'bold', color: colors.text },
    container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 20 },
    scrollContent: { flexGrow: 1, paddingTop: 16 },
    profileCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      padding: 16,
      borderRadius: 12,
      marginBottom: 15,
      elevation: 2,
    },
    avatarWrapper: { marginRight: 15 },
    avatarImage: { width: 56, height: 56, borderRadius: 28 },
    avatarPlaceholder: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    profileInfo: { flex: 1, justifyContent: 'center' },
    petName: { fontSize: 20, fontWeight: 'bold', color: colors.text },
    petSubText: { fontSize: 14, color: colors.textMuted },
    statsCard: {
      backgroundColor: colors.surface,
      padding: 16,
      borderRadius: 12,
      marginBottom: 15,
      elevation: 2,
    },
    statsTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    statsTitle: {
      fontSize: 14,
      fontWeight: 'bold',
      color: colors.text,
    },
    statsTotal: {
      fontSize: 13,
      color: colors.textMuted,
      marginBottom: 12,
    },
    statsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    statBadge: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      paddingVertical: 10,
      marginHorizontal: 4,
    },
    statBadgeEmoji: { fontSize: 20 },
    statBadgeCount: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colors.text,
      marginTop: 2,
    },
    statBadgeLabel: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
    metricsHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    rangeSelector: { flexDirection: 'row' },
    rangeChip: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      marginLeft: 6,
    },
    rangeChipSelected: { backgroundColor: '#1976D2', borderColor: '#1976D2' },
    rangeChipText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
    rangeChipTextSelected: { color: colors.white },
    shareReportBtn: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#1976D2',
      paddingVertical: 10,
      borderRadius: 10,
      marginTop: 14,
    },
    shareReportText: { color: colors.white, fontWeight: 'bold', fontSize: 13 },
    historyTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 10,
    },
    historyTitle: {
      fontSize: 15,
      fontWeight: 'bold',
      color: colors.text,
    },
    list: { width: '100%' },
    emptyState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 40,
    },
    emptyStateIcon: { marginBottom: 8 },
    emptyStateText: {
      fontSize: 13,
      color: colors.textMuted,
      marginTop: 8,
      textAlign: 'center',
    },
    historyItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surface,
      padding: 14,
      borderRadius: 10,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    itemContent: { flex: 1, paddingRight: 10 },
    itemDateRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    itemDate: { fontSize: 14, fontWeight: '600', color: colors.text },
    detailsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      marginTop: 4,
    },
    detailsText: { fontSize: 13, color: colors.textMuted, fontWeight: '500' },
    colorBox: {
      width: 14,
      height: 14,
      borderRadius: 7,
      marginLeft: 6,
      borderWidth: 1,
      borderColor: colors.border,
    },
    coordsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 4,
    },
    coordsText: { fontSize: 11, color: colors.textMuted },
    poopBadge: { fontSize: 22, marginLeft: 4 },
  });
