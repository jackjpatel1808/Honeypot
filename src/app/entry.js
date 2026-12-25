import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { View, ScrollView, KeyboardAvoidingView, Platform, Image } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Picker from 'expo-image-picker';
import { requireOptionalNativeModule } from 'expo';
import { useBook } from '../store';
import {
  T,
  Tap,
  Button,
  Sheet,
  Field,
  Segments,
  Icon,
  Badge,
  Glow,
  back,
  row,
  between,
  center,
  circle,
  ink,
  muted,
  red,
  bg,
} from '../ui';
import { billTotal, money, paise, label, validDate, shift } from '../money';

export default function Entry() {
  const { profile: p, update, today } = useBook();
  const { id, scan } = useLocalSearchParams();
  const old = p.entries.find((e) => e.id === id);
  const [type, setType] = useState(old?.category === 'Income' ? 'Income' : 'Expense');
  const [category, setCategory] = useState(old && old.category !== 'Income' ? old.category : 'Food');
  const [input, setInput] = useState(old ? String(old.amount / 100) : '');
  const [note, setNote] = useState(old?.note || '');
  const [account, setAccount] = useState(old ? old.account : 'Savings account');
  const [date, setDate] = useState(old?.date || today);
  const [panel, setPanel] = useState(scan ? 'Scan bill' : '');
  const [photo, setPhoto] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  const income = type === 'Income';
  const amount = paise(input);
  const dateOK = validDate(date) && date <= today;
  function press(key) {
    if (key === 'delete') return setInput(input.slice(0, -1));
    const value = key === '.' && !input ? '0.' : input + key;
    if (paise(value) !== null) setInput(value.replace(/^0(?=\d)/, ''));
  }
  function save() {
    if (!amount || !dateOK || busy) return;
    const now = new Date();
    const entry = {
      id: old?.id || randomUUID(),
      timestamp: old?.timestamp ?? now.getTime(),
      source: old?.source ?? (photo?'receipt':'typed'),
      currency: old?.currency ?? p.currency,
      createdAt: old ? old.createdAt : now.getTime(),
      date,
      amount,
      category: income ? 'Income' : category,
      note: note.trim(),
      account,
      time: old?.time ?? now.getHours() * 60 + now.getMinutes(),
    };
    update((data) => ({ entries: [entry, ...data.entries.filter((e) => e.id !== entry.id)] }));
    back();
  }
  async function readBill(camera) {
    setBusy(true);
    try {
      if (camera && !(await Picker.requestCameraPermissionsAsync()).granted) {
        setMessage('Camera access is off. Choose a photo instead.');
        return;
      }
      const result = await (camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync)({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (result.canceled) return;
      const uri = result.assets[0].uri;
      setPhoto(uri);
      const reader = requireOptionalNativeModule('ExpoTextExtractor');
      if (!reader?.isSupported) {
        setMessage('Enter the total from the photo. Automatic reading needs a native build.');
        return;
      }
      const lines = await reader.extractTextFromImage(uri.replace('file://', ''));
      const found = billTotal(lines);
      if (found) setInput(String(found / 100));
      if (!note && lines.length) setNote(lines[0].slice(0, 64));
      setMessage(
        found
          ? 'Check the scanned total before saving.'
          : 'Total unclear. Enter the amount from the photo.',
      );
    } catch {
      setMessage('Could not read the bill. Try another photo or enter it manually.');
    } finally {
      setBusy(false);
      setPanel('');
    }
  }
  const display =
    money(Math.floor((amount || 0) / 100) * 100) +
    (input.includes('.') ? '.' + input.split('.')[1] : '');
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={['#e0eafc', bg, bg]} style={{ flex: 1 }}>
        <Glow id="warm" x="96%" y="0%" r="55%" color="#ffe4cf" />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: Math.max(48, insets.top),
            maxWidth: 520,
            width: '100%',
            alignSelf: 'center',
          }}
        >
          <View style={[between, { paddingHorizontal: 16 }]}>
            <Tap label="Back" onPress={back} style={circle(44)}>
              <Icon name="Back" />
            </Tap>
            <T font="Title" size={22}>
              {old ? 'Edit entry' : 'New entry'}
            </T>
            {old ? (
              <Tap onPress={() => setPanel('Delete entry?')} label="Delete entry" style={circle(44)}>
                <Icon name="Delete" color={red} />
              </Tap>
            ) : (
              <View style={{ width: 44 }} />
            )}
          </View>
          <View style={{ alignSelf: 'center', width: 224, marginVertical: 12 }}>
            <Segments dark options={['Expense', 'Income']} value={type} onChange={setType} />
          </View>
          <View style={center}>
            <T color={muted} size={13}>
              Amount
            </T>
            <T
              font="Medium"
              size={56}
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{ lineHeight: 70, letterSpacing: -1.5, maxWidth: '94%' }}
            >
              {display}
            </T>
          </View>
          {income ? (
            <View style={[center, { height: 100, gap: 4 }]}>
              <Badge name="Income" />
              <T>Income</T>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}
            >
              {['Food', 'Travel', 'Shopping', 'Bills', 'Other'].map((c) => (
                <Tap
                  key={c}
                  onPress={() => setCategory(c)}
                  accessibilityState={{ selected: category === c }}
                  style={[
                    center,
                    {
                      width: 83,
                      height: 80,
                      gap: 6,
                      borderRadius: 22,
                      backgroundColor: 'white',
                      borderColor: c === category ? ink : 'transparent',
                      borderWidth: 2,
                    },
                  ]}
                >
                  <Badge name={c} size={36} />
                  <T size={12} font="Medium">
                    {c}
                  </T>
                </Tap>
              ))}
            </ScrollView>
          )}
          <View
            style={{
              flexGrow: 1,
              backgroundColor: 'white',
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              paddingHorizontal: 16,
              paddingBottom: Math.max(insets.bottom, 22),
            }}
          >
            <View
              style={{
                width: 40,
                height: 4,
                borderRadius: 4,
                backgroundColor: '#dde0e4',
                alignSelf: 'center',
                marginVertical: 10,
              }}
            />
            {!!message && (
              <T style={{ marginBottom: 8 }} color={muted}>
                {message}
              </T>
            )}
            {!!photo && (
              <Image
                source={{ uri: photo }}
                style={{ height: 200, width: '100%', marginBottom: 12 }}
                resizeMode="contain"
                accessibilityLabel="Bill preview"
              />
            )}
            <View style={{ borderRadius: 20, backgroundColor: '#f4f5f7', paddingHorizontal: 16 }}>
              <View style={row}>
                <T color={muted} style={{ width: 76 }} size={13}>
                  Note
                </T>
                <View style={{ flex: 1 }}>
                  <Field
                    placeholder="What was it for?"
                    value={note}
                    onChangeText={setNote}
                    style={{ fontSize: 14, paddingHorizontal: 0 }}
                  />
                </View>
              </View>
              {[
                ['Date', (date === today ? 'Today, ' : '') + label(date)],
                ['Account', account ?? 'Unassigned'],
              ].map(([key, value]) => (
                <Tap
                  key={key}
                  onPress={() => setPanel(key)}
                  style={[row, { height: 46, borderTopWidth: 1, borderColor: '#e8e9eb' }]}
                >
                  <T color={muted} size={13} style={{ width: 76 }}>
                    {key}
                  </T>
                  <T font="Medium">{value}</T>
                </Tap>
              ))}
            </View>
            <View style={{ flexGrow: 1, justifyContent: 'space-evenly', paddingVertical: 6 }}>
              {['123', '456', '789', '.0x'].map((keys) => (
                <View key={keys} style={row}>
                  {keys.split('').map((k) => (
                    <Tap
                      key={k}
                      label={k === 'x' ? 'Backspace' : k}
                      onPress={() => press(k === 'x' ? 'delete' : k)}
                      style={[center, { flex: 1, minHeight: 52 }]}
                    >
                      {k === 'x' ? <Icon name="Delete" size={21} /> : <T size={24}>{k}</T>}
                    </Tap>
                  ))}
                </View>
              ))}
            </View>
            <Button disabled={!amount || busy || !dateOK} onPress={save}>
              {busy ? 'Scanning…' : old ? 'Save changes' : income ? 'Save income' : 'Save expense'}
            </Button>
          </View>
        </ScrollView>
      </LinearGradient>
      {!!panel && (
        <Sheet title={panel} onClose={() => setPanel('')}>
          {panel === 'Scan bill' && (
            <>
              {Platform.OS !== 'web' && (
                <Button disabled={busy} onPress={() => readBill(true)}>
                  Take a photo
                </Button>
              )}
              <Button disabled={busy} light onPress={() => readBill(false)}>
                Choose bill photo
              </Button>
            </>
          )}
          {panel === 'Date' && (
            <DateEdit
              date={date}
              today={today}
              done={(d) => {
                setDate(d);
                setPanel('');
              }}
            />
          )}
          {panel === 'Account' &&
            ['Savings account', 'Cash', 'Credit card'].map((a) => (
              <Button
                light={a !== account}
                key={a}
                onPress={() => {
                  setAccount(a);
                  setPanel('');
                }}
              >
                {a}
              </Button>
            ))}
          {panel === 'Delete entry?' && old && (
            <Button
              style={{ backgroundColor: red }}
              onPress={() => {
                setPanel('');
                update((data) => ({ entries: data.entries.filter((e) => e.id !== id) }));
                back();
              }}
            >
              Delete {money(old.amount)}
            </Button>
          )}
        </Sheet>
      )}
    </KeyboardAvoidingView>
  );
}
function DateEdit({ date, today, done }) {
  const [draft, setDraft] = useState(date);
  return (
    <>
      <Field value={draft} onChangeText={setDraft} title="Date (YYYY-MM-DD)" maxLength={10} />
      <View style={between}>
        {[0, -1, -2].map((n) => (
          <Button key={n} light onPress={() => done(shift(today, n))}>
            {['Today', 'Yesterday', label(shift(today, -2))][-n]}
          </Button>
        ))}
      </View>
      <Button disabled={!validDate(draft) || draft > today} onPress={() => done(draft)}>
        Use date
      </Button>
    </>
  );
}
