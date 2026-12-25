import { useState } from 'react';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { ActivityIndicator, View, Text, Button } from 'react-native';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { Ledger, useBook } from '../store';
import { FloatingNav, tabs } from '../ui';

const tabRoutes = new Map(tabs.map((name) => ['/' + name.toLowerCase(), name]));

function Routes() {
  const { profile } = useBook();
  const pathname = (usePathname() || '').replace(/\/+$/, '') || '/';
  const activeTab = tabRoutes.get(pathname);
  const [lastTab, setLastTab] = useState('Home');
  if (activeTab && activeTab !== lastTab) setLastTab(activeTab);
  return (
    <View style={{ flex: 1, backgroundColor: '#f2f2f0' }}>
      <Stack
        key={profile ? 'tracker' : 'welcome'}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#f2f2f0' },
          gestureEnabled: true,
          animation: 'fade_from_bottom',
          animationDuration: 240,
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade', animationDuration: 220 }} />
        <Stack.Protected guard={!!profile}>
          {['home', 'insights', 'history', 'budgets'].map((name) => (
            <Stack.Screen
              key={name}
              name={name}
              options={{
                animation: 'fade',
                animationDuration: 200,
                animationTypeForReplace: 'push',
              }}
            />
          ))}
          <Stack.Screen
            name="entry"
            options={{ animation: 'slide_from_bottom', animationDuration: 260 }}
          />
          <Stack.Screen
            name="forecast"
            options={{ animation: 'slide_from_right', animationDuration: 250 }}
          />
          <Stack.Screen
            name="goal"
            options={{ animation: 'slide_from_right', animationDuration: 250 }}
          />
        </Stack.Protected>
      </Stack>
      {!!profile && <FloatingNav activeTab={activeTab || lastTab} visible={!!activeTab} />}
    </View>
  );
}
export default function Layout() {
  const [loaded, error] = useFonts({
    Geist: Geist_400Regular,
    Medium: Geist_500Medium,
    Semi: Geist_600SemiBold,
    News: Newsreader_400Regular,
    Title: Newsreader_500Medium,
  });
  const spinner = <ActivityIndicator style={{ flex: 1 }} />;
  if (!loaded && !error) return spinner;
  return (
    <Ledger
      loading={spinner}
      errorView={(message, retry) => (
        <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
          <Text>{message}</Text>
          <Button title="Retry" onPress={retry} />
        </View>
      )}
    >
      <StatusBar style="dark" />
      <Routes />
    </Ledger>
  );
}
