// Stack của tab Đóng góp (02/12/2026): gộp "Giờ đóng góp" + các màn quyên góp / cho mượn /
// đóng góp của tôi — trước đây các mục này nằm sâu trong tab Hồ sơ nên khó tiếp cận.
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { TimesheetScreen } from '../features/volunteer/TimesheetScreen';
import { MyContributionsScreen } from '../features/volunteer/profile/MyContributionsScreen';
import { PledgeScreen } from '../features/volunteer/profile/PledgeScreen';
import { LoanOfferScreen } from '../features/volunteer/profile/LoanOfferScreen';
import { FinanceStatementScreen } from '../features/volunteer/FinanceStatementScreen';
import { HeaderBack } from './HeaderBack';
import { colors } from '../theme/tokens';
import type { ContributionsStackParamList } from './types';

const Stack = createNativeStackNavigator<ContributionsStackParamList>();

export function ContributionsNavigator() {
  const { t } = useTranslation();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.panel },
        headerTintColor: colors.ink,
        headerTitleAlign: 'center',
        headerTitleStyle: { fontWeight: '800', fontSize: 18 },
      }}
    >
      <Stack.Screen
        name="Timesheet"
        component={TimesheetScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MyContributions"
        component={MyContributionsScreen}
        options={{ headerLeft: () => <HeaderBack />, title: t('contrib.title') }}
      />
      <Stack.Screen
        name="Pledge"
        component={PledgeScreen}
        options={{ headerLeft: () => <HeaderBack />, title: t('pledge.title') }}
      />
      <Stack.Screen
        name="LoanOffer"
        component={LoanOfferScreen}
        options={{ headerLeft: () => <HeaderBack />, title: t('loan.title') }}
      />
      <Stack.Screen
        name="FinanceStatement"
        component={FinanceStatementScreen}
        options={{ headerLeft: () => <HeaderBack />, title: t('finance.title') }}
      />
    </Stack.Navigator>
  );
}
