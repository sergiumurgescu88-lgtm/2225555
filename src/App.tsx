import { AppProviders } from '@/components/providers/AppProviders';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DashboardOverview } from '@/components/dashboard/DashboardOverview';

export default function App() {
  return (
    <AppProviders>
      <DashboardLayout>
        <DashboardOverview />
      </DashboardLayout>
    </AppProviders>
  );
}
