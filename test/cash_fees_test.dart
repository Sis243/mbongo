import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/services/cash_operation_session.dart';
import 'package:mbongo/screens/agent/agent_redeem_code_screen.dart';
import 'package:mbongo/screens/deposit/cinetpay_deposit_screen.dart';

class _CashApi implements DioClient {
  final calls = <(String, Map<String, dynamic>)>[];
  bool lost = false;
  bool stale = false;
  bool replayed = false;
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> data,
      {bool auth = true}) async {
    calls.add((path, Map.of(data)));
    if (path.endsWith('/quote')) {
      return {
        'amount': data['amount'],
        'currency': data['currency'],
        'fee': 20,
        'total': (data['amount'] as num) + 20
      };
    }
    if (path.endsWith('/preview')) {
      return {
        'amount': 1000,
        'fee': 20,
        'total': 1020,
        'currency': 'CDF',
        'agentCommission': 5,
        'replayed': replayed,
        'reference': 'QA-RECEIPT'
      };
    }
    if (path.endsWith('/redeem')) {
      return {
        'success': true,
        'amount': 1000,
        'fee': 20,
        'total': 1020,
        'currency': 'CDF',
        'agentCommission': 5,
        'replayed': false,
        'reference': 'QA-RECEIPT'
      };
    }
    if (stale) {
      stale = false;
      throw const ApiException('Confirmez les frais du devis', statusCode: 400);
    }
    if (lost) {
      lost = false;
      throw const ApiException('Réponse perdue');
    }
    return {'status': 'PENDING', 'paymentUrl': null};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues(
        {'mb_bio_phone': '000', 'mb_bio_pin': '1234'});
  });
  test(
      'lost response reuses accepted tariff and key; another amount gets a new key',
      () async {
    final api = _CashApi();
    final operation = CashOperationSession();
    final request = {'amount': 1000, 'currency': 'CDF'};
    await operation.prepare(api, '/transactions/deposit/quote', request);
    api.lost = true;
    await expectLater(operation.submit(api, '/transactions/deposit/cinetpay'),
        throwsA(isA<ApiException>()));
    final first = api.calls.last.$2;
    await operation.prepare(api, '/transactions/deposit/quote', request);
    await operation.submit(api, '/transactions/deposit/cinetpay');
    expect(api.calls.last.$2, first);
    expect(api.calls.where((c) => c.$1.endsWith('/quote')), hasLength(1));
    expect(first['expectedFee'], 20);
    await operation.prepare(api, '/transactions/deposit/quote',
        {'amount': 2000, 'currency': 'CDF'});
    await operation.submit(api, '/transactions/deposit/cinetpay');
    expect(api.calls.last.$2['idempotencyKey'], isNot(first['idempotencyKey']));
  });
  test('a rejected tariff fetches a new quote before the next payment',
      () async {
    final api = _CashApi()..stale = true;
    final operation = CashOperationSession();
    final request = {'amount': 1000, 'currency': 'CDF'};
    await operation.prepare(api, '/transactions/deposit/quote', request);
    await expectLater(operation.submit(api, '/transactions/deposit/cinetpay'),
        throwsA(isA<ApiException>()));
    await operation.prepare(api, '/transactions/deposit/quote', request);
    expect(api.calls.where((c) => c.$1.endsWith('/quote')), hasLength(2));
  });
  Future<void> pumpAgent(WidgetTester tester, _CashApi api) async {
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: const MaterialApp(home: AgentRedeemCodeScreen())));
    await tester.enterText(find.byType(TextField), '123456');
    await tester.tap(find.text('Valider le retrait'));
    await tester.pump(const Duration(milliseconds: 400));
  }

  testWidgets(
      'agent previews cash, total and CDF commission; cancelling never redeems',
      (tester) async {
    final api = _CashApi();
    await pumpAgent(tester, api);
    expect(find.textContaining('Frais client'), findsOneWidget);
    expect(find.textContaining('Votre commission'), findsOneWidget);
    expect(api.calls.where((c) => c.$1.endsWith('/redeem')), isEmpty);
    await tester.tap(find.text('Annuler'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls.where((c) => c.$1.endsWith('/redeem')), isEmpty);
  });
  testWidgets('agent confirms the exact cash amount before redeeming',
      (tester) async {
    final api = _CashApi();
    await pumpAgent(tester, api);
    await tester.tap(find.text('Confirmer le retrait'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls.last.$2, {'code': '123456', 'expectedAmount': 1000});
    expect(find.textContaining('Remettez CDF 1000.00'), findsOneWidget);
    expect(find.textContaining('Commission :'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
      'a previously redeemed code shows receipt without a second cash handover',
      (tester) async {
    final api = _CashApi()..replayed = true;
    await pumpAgent(tester, api);
    expect(find.textContaining('Ne remettez pas'), findsOneWidget);
    expect(find.textContaining('QA-RECEIPT'), findsOneWidget);
    expect(api.calls.where((c) => c.$1.endsWith('/redeem')), isEmpty);
  });
  testWidgets(
      'deposit displays fees before submission and never announces an unknown checkout as paid',
      (tester) async {
    final api = _CashApi();
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: const MaterialApp(home: CinetpayDepositScreen())));
    await tester.enterText(find.byType(TextField).first, '1000');
    await tester.ensureVisible(find.text('Payer avec CinetPay'));
    await tester.tap(find.text('Payer avec CinetPay'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Total à payer'), findsOneWidget);
    expect(find.text('Frais'), findsOneWidget);
    expect(api.calls, hasLength(1));
    await tester.enterText(
        find.widgetWithText(TextField, 'Code PIN de confirmation'), '1234');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(find.text('Confirmer'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Confirmer'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls.last.$2['expectedFee'], 20);
    expect(api.calls.last.$2['idempotencyKey'], isNotEmpty);
    expect(find.textContaining('Paiement en cours de vérification'),
        findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
