import { useEffect, useState } from 'react';
import { T, Tap, Button, Field, Sheet, Glow, Badge, center, card, row, muted, red } from '../ui';
import { Bars, Ring } from '../charts';
import { useBook } from '../store';
import { useRouter } from '../router';
import { demo, stats, createProfile, paise } from '../money';
import { randomUUID } from '../uuid';

const week = stats(demo(), '2026-12-24').week;

export default function Welcome() {
  const { profile, profiles, select } = useBook();
  const { replace } = useRouter();
  const [panel, setPanel] = useState('');
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [budget, setBudget] = useState('');
  const [error, setError] = useState('');
  const [dims, setDims] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));

  useEffect(() => {
    const onResize = () => setDims({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (profile) replace('/home');
  }, [profile, replace]);

  if (profile) return null;

  const artHeight = Math.max(390, dims.height - 320);
  const scale = Math.min(artHeight / 524, dims.width / 390, 1.15);

  function start() {
    if (!name.trim() || !paise(budget) || paise(balance || '0') === null) {
      return setError('Enter a name, valid balance and a positive monthly budget.');
    }
    select(randomUUID(), createProfile(name.trim(), paise(balance || '0'), paise(budget)));
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#254eb2', display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          ...center,
          position: 'relative',
          height: artHeight + 36,
          paddingBottom: 36,
          overflow: 'hidden',
        }}
      >
        <Glow id="sky" x="95%" y="12%" r="55%" color="#91b6ef" />
        <Glow id="violet" x="5%" y="72%" r="39%" color="#7269d8" />
        <Glow id="peach" x="86%" y="84%" r="44%" color="#ebbcad" />
        <div
          style={{
            position: 'relative',
            width: 390,
            height: 524,
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              ...card,
              position: 'absolute',
              top: 84,
              left: 28,
              width: 270,
              height: 210,
              padding: 18,
              transform: 'rotate(-5deg)',
              boxShadow: '0 20px 42px #18235344',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <T color={muted} size={13}>
              Last 7 days
            </T>
            <T font="Medium" size={28}>
              ₹10,768
            </T>
            <Bars week={week} small />
          </div>
          <div
            style={{
              ...row,
              ...card,
              position: 'absolute',
              top: 330,
              right: 24,
              width: 232,
              height: 64,
              gap: 12,
              transform: 'rotate(4deg)',
              boxShadow: '0 14px 30px #18235333',
            }}
          >
            <Badge name="Food" />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <T font="Medium">Dinner</T>
              <T color={muted} size={12}>
                Today
              </T>
            </div>
            <T font="Semi">−₹420</T>
          </div>
          <div
            style={{
              ...row,
              ...card,
              position: 'absolute',
              top: 422,
              left: 30,
              height: 60,
              borderRadius: 32,
              padding: 10,
              paddingRight: 20,
              gap: 12,
              boxShadow: '0 14px 30px #18235333',
            }}
          >
            <Ring fraction={0.72} size={42} color="#2f9e73" track="#e4f3e9" />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <T font="Medium" size={13}>
                Budget used
              </T>
              <T color="#176438" size={12}>
                On track
              </T>
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          position: 'relative',
          backgroundColor: 'white',
          marginTop: -36,
          borderTopLeftRadius: 36,
          borderTopRightRadius: 36,
          padding: 24,
          paddingTop: 30,
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div style={{ width: '100%', maxWidth: 460, display: 'flex', flexDirection: 'column' }}>
          <T
            style={{ textAlign: 'center', lineHeight: '44px', whiteSpace: 'pre-line' }}
            font="News"
            size={dims.width < 360 ? 34 : 40}
          >
            {'Spend calmly.\nSave on purpose.'}
          </T>
          <T color={muted} style={{ textAlign: 'center', lineHeight: '21px', margin: '18px 0' }}>
            See what’s safe to spend, spot tight days early and put money aside for what matters.
          </T>
          <Button onPress={() => setPanel('Get started')}>Get started</Button>
          <Tap onPress={() => setPanel('Saved ledgers')} style={{ ...center, height: 52, width: '100%' }}>
            <T font="Medium" size={13}>
              Open a saved ledger
            </T>
          </Tap>
        </div>
      </div>

      {!!panel && (
        <Sheet title={panel} onClose={() => setPanel('')}>
          {panel === 'Get started' ? (
            <>
              <Button light onPress={() => select('personal')}>
                Continue offline
              </Button>
              <Field title="Your name" value={name} onChangeText={setName} placeholder="Name" />
              <Field
                title="Opening balance (₹)"
                inputMode="decimal"
                value={balance}
                onChangeText={setBalance}
                placeholder="0"
              />
              <Field
                title="Monthly spending budget (₹)"
                inputMode="decimal"
                value={budget}
                onChangeText={setBudget}
                placeholder="50000"
              />
              {!!error && <T color={red}>{error}</T>}
              <Button onPress={start}>Create local ledger</Button>
            </>
          ) : (
            <>
              <T color={muted}>
                {Object.keys(profiles).length
                  ? 'Choose a ledger saved on this browser.'
                  : 'No ledgers saved on this browser yet.'}
              </T>
              {Object.entries(profiles)
                .filter(([id]) => id !== 'demo')
                .map(([id, p]) => (
                  <Button key={id} onPress={() => select(id)}>
                    {p.name}
                  </Button>
                ))}
              <Button light onPress={() => setPanel('Get started')}>
                Create a ledger
              </Button>
            </>
          )}
          <Button light onPress={() => select('demo', profiles.demo || demo())}>
            {profiles.demo ? 'Resume demo' : 'Try the Figma demo'}
          </Button>
        </Sheet>
      )}
    </div>
  );
}
