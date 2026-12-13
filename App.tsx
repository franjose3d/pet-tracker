import React, { useState, useEffect } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { WalkScreen } from './src/presentation/screens/WalkScreen';
import { ProfileScreen } from './src/presentation/screens/ProfileScreen';
import { PetEventScreen } from './src/presentation/screens/PetEventScreen';
import { LoginScreen } from './src/presentation/screens/LoginScreen';
import { Scene3DPocScreen } from './src/presentation/screens/Scene3DPocScreen';
import { TiendaScreen } from './src/presentation/screens/TiendaScreen';
import { CartillaScreen } from './src/presentation/screens/CartillaScreen';
import { RootStackParamList } from './src/presentation/navigation/RootStackParamList';
import { TabParamList } from './src/presentation/navigation/TabParamList';
import { DependencyProvider, authService } from './src/presentation/context/DependencyContext';
import { ActivePetProvider } from './src/presentation/context/ActivePetContext';
import { ThemeProvider, useTheme } from './src/presentation/context/ThemeContext';
import { User } from './src/domain/entities/User';

const Tab = createBottomTabNavigator<TabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

interface MainNavigatorProps {
  onLogout: () => void;
}

// Stack raíz, por encima de las pestañas: PetEvent se abre aquí (no dentro de
// la pestaña Perfil) para poder abrirse desde cualquier pestaña y volver
// siempre a la que estaba activa, en vez de forzar el cambio a "Profile".
const MainNavigator: React.FC<MainNavigatorProps> = ({ onLogout }) => (
  <NavigationContainer>
    <RootStack.Navigator screenOptions={{ headerShown: false }}>
      <RootStack.Screen name="Tabs">
        {() => <TabNavigator onLogout={onLogout} />}
      </RootStack.Screen>
      <RootStack.Screen name="PetEvent" component={PetEventScreen} />
      {/* Apilada por encima de "Tabs": la pestaña POC 3D (con la escena 3D) no
          se desmonta debajo (ver TiendaScreen/Scene3DPocScreen). */}
      <RootStack.Screen name="Tienda" component={TiendaScreen} />
      <RootStack.Screen name="Cartilla" component={CartillaScreen} />
    </RootStack.Navigator>
  </NavigationContainer>
);

const TabNavigator: React.FC<MainNavigatorProps> = ({ onLogout }) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      initialRouteName="Profile"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 8,
          paddingTop: 8,
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          elevation: 8,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
        tabBarIcon: ({ color, size }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'footsteps';

          if (route.name === 'Walk') {
            iconName = 'footsteps';
          } else if (route.name === 'Profile') {
            iconName = 'paw';
          } else if (route.name === 'Scene3DPoc') {
            iconName = 'cube';
          }

          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Profile" options={{ tabBarLabel: 'Perfil' }}>
        {(props) => <ProfileScreen {...props} onLogout={onLogout} />}
      </Tab.Screen>
      <Tab.Screen
        name="Walk"
        component={WalkScreen}
        options={{ tabBarLabel: 'Paseo' }}
      />
      {/* TEMPORAL: pestaña de POC para validar el pipeline 3D (Fase 0). */}
      <Tab.Screen
        name="Scene3DPoc"
        component={Scene3DPocScreen}
        options={{ tabBarLabel: 'POC 3D' }}
      />
    </Tab.Navigator>
  );
};

const AppContent: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { colors, isDark } = useTheme();

  useEffect(() => {
    authService
      .getCurrentUser()
      .then((user) => {
        setCurrentUser(user);
      })
      .catch((error) => {
        console.error('No se pudo recuperar la sesión al iniciar:', error);
        setCurrentUser(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {loading ? (
        <View
          style={[styles.loadingContainer, { backgroundColor: colors.background }]}
        >
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <DependencyProvider>
          {!currentUser ? (
            <LoginScreen onLoginSuccess={(user) => setCurrentUser(user)} />
          ) : (
            <ActivePetProvider>
              <MainNavigator onLogout={() => setCurrentUser(null)} />
            </ActivePetProvider>
          )}
        </DependencyProvider>
      )}
    </>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
