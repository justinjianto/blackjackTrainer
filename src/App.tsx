import { AppProvider, useApp } from './state/AppContext';
import { BankrollView } from './ui/bankroll/BankrollView';
import { CountingView } from './ui/counting/CountingView';
import { AppShell } from './ui/layout/AppShell';
import { StatsRulesView } from './ui/stats/StatsRulesView';
import { StrategyView } from './ui/strategy/StrategyView';
import { TableView } from './ui/table/TableView';

function MainContent() {
  const { activeTab } = useApp();
  return (
    <AppShell>
      {activeTab === 'table' && <TableView />}
      {activeTab === 'strategy' && <StrategyView />}
      {activeTab === 'counting' && <CountingView />}
      {activeTab === 'bankroll' && <BankrollView />}
      {activeTab === 'stats' && <StatsRulesView />}
    </AppShell>
  );
}

export function App() {
  return (
    <AppProvider>
      <MainContent />
    </AppProvider>
  );
}

export default App;
