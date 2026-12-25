import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { ActivityIndicator, View, Text, Button } from 'react-native';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { Ledger, useBook } from '../store';

function Routes() {
  const { profile } = useBook();
  return (
    <Stack
      key={profile ? 'tracker' : 'welcome'}
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#f2f2f0' } }}
    >
      <Stack.Screen name="index" />
      <Stack.Protected guard={!!profile}>
        {['home', 'insights', 'history', 'budgets'].map((name) => (
          <Stack.Screen key={name} name={name} options={{ animation: 'none' }} />
        ))}
        <Stack.Screen name="entry" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="forecast" />
        <Stack.Screen name="goal" />
      </Stack.Protected>
    </Stack>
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
