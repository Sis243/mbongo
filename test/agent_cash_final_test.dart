import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/screens/agent/agent_cashin_screen.dart';
import 'package:mbongo/screens/agent/agent_dashboard_screen.dart';
import 'package:mbongo/screens/agent/agent_redeem_code_screen.dart';
import 'package:mbongo/widgets/business/business_wallet_card.dart';

class _AgentApi implements DioClient {
  final calls = <(String, Map<String, dynamic>)>[];
  bool loseResponse = false;
  @override
  Future<Map<String, dynamic>> get(String path) async =>
      {'balance': 100000, 'usdBalance': 50};
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> data,
      {bool auth = true}) async {
    calls.add((path, Map.of(data)));
    if (path.endsWith('/quote')) {
      return {
        'amount': data['amount'],
        'currency': data['currency'],
        'fee': 5,
        'total': 1005
      };
    }
    expect(path, '/transactions/agent/deposit');
    if (loseResponse) {
      loseResponse = false;
      throw const ApiException('Réponse perdue');
    }
    return {
      'amount': 1000,
      'currency': 'CDF',
      'reference': 'QA-CASH-RECEIPT',
      'status': 'SUCCESS'
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets(
      'cash deposit requires cash confirmation and reuses the request after a lost response',
      (tester) async {
    final api = _AgentApi()..loseResponse = true;
    await tester.pumpWidget(ProviderScope(overrides: [
      dioClientProvider.overrideWithValue(api),
      agentProfileProvider.overrideWith((ref) async => {}),
    ], child: const MaterialApp(home: AgentCashInScreen())));
    await tester.enterText(find.byType(TextField).at(0), '+243000000002');
    await tester.enterText(find.byType(TextField).at(1), '1000');
    Future<void> start() async {
      await tester.ensureVisible(find.text('Confirmer le Cash-In'));
      await tester.tap(find.text('Confirmer le Cash-In'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
    }

    await start();
    expect(api.calls.where((call) => call.$1 == '/transactions/agent/deposit'),
        isEmpty);
    expect(
        find.textContaining('Votre portefeuille agent sera débité de 1005 CDF'),
        findsOneWidget);
    await tester.tap(find.text('Espèces reçues, exécuter'));
    await tester.pumpAndSettle();
    final first = api.calls.last.$2;
    expect(first['cashReceived'], true);
    expect(first['expectedFee'], 5);
    expect(first.containsKey('userId'), false);
    expect(first.containsKey('agentId'), false);
    await start();
    await tester.tap(find.text('Espèces reçues, exécuter'));
    await tester.pumpAndSettle();
    expect(api.calls.last.$2, first);
    expect(find.textContaining('QA-CASH-RECEIPT'), findsOneWidget);
    expect(api.calls.any((call) => call.$1 == '/transactions/deposit'), false);
  });

  testWidgets(
      'cash-out uses customer withdrawal code instead of an arbitrary debit',
      (tester) async {
    await tester.pumpWidget(
        const ProviderScope(child: MaterialApp(home: AgentCashOutScreen())));
    expect(find.byType(AgentRedeemCodeScreen), findsOneWidget);
    expect(find.text('Téléphone du client'), findsNothing);
  });

  testWidgets(
      'wallet balances remain readable on a narrow screen with larger text',
      (tester) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(
        overrides: [
          businessWalletProvider.overrideWith(
              (ref) async => {'balance': 100000, 'usdBalance': 50})
        ],
        child: MaterialApp(
            home: MediaQuery(
                data: const MediaQueryData(textScaler: TextScaler.linear(1.5)),
                child: Scaffold(
                    body: ListView(
                        children: const [BusinessWalletCard(agent: true)]))))));
    await tester.pumpAndSettle();
    expect(find.text('Mon solde agent'), findsOneWidget);
    expect(find.text('CDF'), findsOneWidget);
    expect(find.text('USD'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
