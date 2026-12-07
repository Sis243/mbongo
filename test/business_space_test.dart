import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/business/business_access_provider.dart';
import 'package:mbongo/screens/agent/agent_shell.dart';
import 'package:mbongo/screens/merchant/merchant_shell.dart';
import 'package:mbongo/screens/business/business_space_gate.dart';
import 'package:mbongo/screens/business/business_account_screen.dart';

const _user = AppUser(
    id: 'approved-agent',
    name: 'Compte de recette',
    phone: '+243000000000',
    wallet: WalletInfo(id: 'fixture-wallet', balance: 1000, currency: 'CDF'));

class _Auth extends AuthNotifier {
  @override
  Future<AppUser?> build() async => _user;
  void switchUser(AppUser? user) => state = AsyncData(user);
}

class _AccessApi implements DioClient {
  List<String> roles = ['CLIENT', 'AGENT'];
  bool unavailable = false;
  bool malformed = false;
  final calls = <String>[];
  @override
  Future<Map<String, dynamic>> get(String path) async {
    calls.add(path);
    if (path == '/business-applications/me') {
      if (unavailable) throw const ApiException('Accès indisponibles');
      if (malformed) return {'defaultRole': 'CLIENT'};
      return {'roles': List.of(roles), 'applications': []};
    }
    if (path == '/transactions/agent/profit-log') {
      return {
        'agentName': 'Guichet de recette',
        'agentCode': 'CDC-MBG-AGT-000001',
        'commissionBalance': 0,
        'dailyCashInLimit': 5000000,
        'dailyCashOutLimit': 5000000,
        'transactions': []
      };
    }
    if (path == '/wallet/me') return {'balance': 1000, 'usdBalance': 5};
    if (path == '/merchant/me') {
      return {
        'name': 'Commerce de recette',
        'dailyCount': 0,
        'dailyVolume': 0,
        'recentTransactions': []
      };
    }
    if (path == '/business-applications/policies') return {'data': []};
    throw StateError('Unexpected endpoint: $path');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  Future<ProviderContainer> mount(WidgetTester tester, _AccessApi api) async {
    final container = ProviderContainer(overrides: [
      authProvider.overrideWith(_Auth.new),
      dioClientProvider.overrideWithValue(api)
    ]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    await tester.pumpWidget(UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(
            home: BusinessSpaceGate(
                client: Scaffold(
                    body: Center(child: Text('Accueil client de recette')))))));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    return container;
  }

  testWidgets(
      'approved agent opens the agent space without requesting application policies',
      (tester) async {
    final api = _AccessApi();
    await mount(tester, api);
    expect(find.byType(AgentShell), findsOneWidget);
    expect(find.text('Espace agent'), findsOneWidget);
    expect(find.text('Accueil client de recette'), findsNothing);
    expect(
        api.calls.where((path) => path == '/business-applications/me').length,
        1);
    expect(api.calls.contains('/business-applications/policies'), false);
    expect(tester.takeException(), isNull);
  });
  testWidgets('an approved merchant opens the merchant space', (tester) async {
    final api = _AccessApi()..roles = ['CLIENT', 'MERCHANT'];
    await mount(tester, api);
    expect(find.byType(MerchantShell), findsOneWidget);
    expect(find.text('Commerce de recette'), findsWidgets);
  });
  testWidgets('client and pending accounts cannot enter a professional space',
      (tester) async {
    final api = _AccessApi()..roles = ['CLIENT'];
    await mount(tester, api);
    expect(find.text('Accueil client de recette'), findsOneWidget);
    expect(find.byType(AgentShell), findsNothing);
    expect(find.byType(MerchantShell), findsNothing);
    expect(find.text('Changer'), findsNothing);
  });
  testWidgets('agent can switch to client services and back', (tester) async {
    await mount(tester, _AccessApi());
    await tester.tap(find.text('Changer'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    await tester.tap(find.text('Espace client'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.text('Accueil client de recette'), findsOneWidget);
    expect(find.byType(AgentShell), findsNothing);
    await tester.tap(find.text('Changer'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    await tester.tap(find.text('Espace agent'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.byType(AgentShell), findsOneWidget);
  });
  testWidgets('refresh removes access revoked on the server', (tester) async {
    final api = _AccessApi();
    final container = await mount(tester, api);
    api.roles = ['CLIENT'];
    container.invalidate(businessAccessProvider);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.byType(AgentShell), findsNothing);
    expect(find.text('Accueil client de recette'), findsOneWidget);
  });
  testWidgets('another signed-in account does not inherit agent access',
      (tester) async {
    final api = _AccessApi();
    final container = await mount(tester, api);
    api.roles = ['CLIENT'];
    (container.read(authProvider.notifier) as _Auth).switchUser(const AppUser(
        id: 'different-client',
        name: 'Autre client',
        phone: '+243000000001',
        wallet:
            WalletInfo(id: 'different-wallet', balance: 0, currency: 'CDF')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.byType(AgentShell), findsNothing);
    expect(find.text('Accueil client de recette'), findsOneWidget);
  });
  testWidgets(
      'unavailable role lookup shows retry and grants no professional access',
      (tester) async {
    final api = _AccessApi()..unavailable = true;
    await mount(tester, api);
    expect(find.byType(AgentShell), findsNothing);
    expect(find.text('Réessayer'), findsOneWidget);
    api.unavailable = false;
    await tester.tap(find.text('Réessayer'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.byType(AgentShell), findsOneWidget);
  });
  testWidgets('professional status page labels an approved agent correctly',
      (tester) async {
    await tester.pumpWidget(ProviderScope(overrides: [
      businessAccountsProvider.overrideWith((ref) async => {
            'roles': ['CLIENT', 'AGENT'],
            'applications': [],
            'policies': []
          })
    ], child: const MaterialApp(home: BusinessAccountScreen())));
    await tester.pumpAndSettle();
    expect(find.text('Agent : votre activité est validée'), findsOneWidget);
    expect(find.text('Mon espace agent'), findsOneWidget);
    expect(find.text('Devenir agent'), findsNothing);
  });

  testWidgets(
      'resuming the application refreshes access granted by the direction',
      (tester) async {
    final api = _AccessApi()..roles = ['CLIENT'];
    await mount(tester, api);
    api.roles = ['CLIENT', 'AGENT'];
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.byType(AgentShell), findsOneWidget);
  });

  testWidgets(
      'an incomplete server response shows retry instead of declaring the user a client',
      (tester) async {
    final api = _AccessApi()..malformed = true;
    await mount(tester, api);
    expect(
        find.text('Vos accès professionnels ne peuvent pas être actualisés.'),
        findsOneWidget);
    expect(find.byType(AgentShell), findsNothing);
  });

  testWidgets(
      'another approved agent refreshes the professional profile and wallet',
      (tester) async {
    final api = _AccessApi();
    final container = await mount(tester, api);
    final profileReads = api.calls
        .where((path) => path == '/transactions/agent/profit-log')
        .length;
    final walletReads = api.calls.where((path) => path == '/wallet/me').length;
    (container.read(authProvider.notifier) as _Auth).switchUser(const AppUser(
        id: 'another-approved-agent',
        name: 'Autre agent',
        phone: '+243000000002',
        wallet: WalletInfo(id: 'another-wallet', balance: 0, currency: 'CDF')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(
        api.calls
            .where((path) => path == '/transactions/agent/profit-log')
            .length,
        greaterThan(profileReads));
    expect(api.calls.where((path) => path == '/wallet/me').length,
        greaterThan(walletReads));
  });
  testWidgets('logout does not request protected professional data again',
      (tester) async {
    final api = _AccessApi();
    final container = await mount(tester, api);
    final calls = api.calls.length;
    (container.read(authProvider.notifier) as _Auth).switchUser(null);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(api.calls.length, calls);
    expect(find.byType(AgentShell), findsNothing);
  });
}
