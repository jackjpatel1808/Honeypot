import { useState } from 'react';
import { Ledger, useBook } from './store';
import { RouterProvider, useRouter } from './router';
import { FloatingNav, Snackbar, tabs, Button, T, center, bg, muted } from './ui';
import Welcome from './screens/Welcome';
import Home from './screens/Home';
import Insights from './screens/Insights';
import History from './screens/History';
import Budgets from './screens/Budgets';
import Entry from './screens/Entry';
import Forecast from './screens/Forecast';
import Goal from './screens/Goal';
import Balances from './screens/Balances';
import Upcoming from './screens/Upcoming';
import Debts from './screens/Debts';
import DataTransfer from './screens/DataTransfer';
import Settings from './screens/Settings';
import LockScreen from './components/LockScreen';

const tabRoutes = new Map(tabs.map((name) => ['/' + name.toLowerCase(), name]));
tabRoutes.set('/', 'Home');

function Routes() {
  const { profile, snackbar, undoLastSave, locked } = useBook();
  const { pathname } = useRouter();
  const activeTab = tabRoutes.get(pathname);
  const [lastTab, setLastTab] = useState('Home');
  if (activeTab && activeTab !== lastTab) setLastTab(activeTab);

  let screen;
  if (!profile) {
    screen = <Welcome />;
  } else {
    switch (pathname) {
      case '/insights':
        screen = <Insights />;
        break;
      case '/history':
        screen = <History />;
        break;
      case '/budgets':
        screen = <Budgets />;
        break;
      case '/entry':
        screen = <Entry />;
        break;
      case '/forecast':
        screen = <Forecast />;
        break;
      case '/goal':
        screen = <Goal />;
        break;
      case '/balances':
        screen = <Balances />;
        break;
      case '/upcoming':
        screen = <Upcoming />;
        break;
      case '/debts':
        screen = <Debts />;
        break;
      case '/data':
        screen = <DataTransfer />;
        break;
      case '/settings':
        screen = <Settings />;
        break;
      case '/home':
      case '/':
      default:
        screen = <Home />;
        break;
    }
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: bg }}>
      {screen}
      {!!profile && <FloatingNav activeTab={activeTab || lastTab} visible={!!activeTab} />}
      {snackbar && !locked && (
        <Snackbar
          message={snackbar.message}
          actionLabel={snackbar.undoLabel}
          onAction={undoLastSave}
        />
      )}
      {locked && <LockScreen />}
    </div>
  );
}

export default function App() {
  const loading = (
    <div style={{ ...center, height: '100vh', backgroundColor: bg }}>
      <T color={muted}>Loading Honeypot…</T>
    </div>
  );
  return (
    <RouterProvider>
      <Ledger
        loading={loading}
        errorView={(message, retry) => (
          <div
            style={{
              ...center,
              flexDirection: 'column',
              gap: 16,
              height: '100vh',
              padding: 24,
              backgroundColor: bg,
            }}
          >
            <T>{message}</T>
            <Button style={{ maxWidth: 220 }} onPress={retry}>
              Retry
            </Button>
          </div>
        )}
      >
        <Routes />
      </Ledger>
    </RouterProvider>
  );
}
