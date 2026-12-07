import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/services/merchant_payment_session.dart';
import 'package:mbongo/screens/qr/qr_scan_router.dart';
import 'package:mbongo/screens/transfer/qr_scanner_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MerchantApi implements DioClient {
  final requests = <Map<String, dynamic>>[];
  bool loseResponse = false;
  bool changedFee = false;
  bool pending = false;

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    requests.add({'path': path, ...body});
    if (path.endsWith('merchant-quote')) {
      return {
        'merchantId': 'merchant-verified',
        'merchant': 'Boutique vérifiée',
        'amount': body['amount'],
        'fee': 1.25,
        'total': (body['amount'] as num) + 1.25
      };
    }
    if (loseResponse) {
      loseResponse = false;
      throw const ApiException('Réponse réseau perdue');
    }
    if (changedFee) {
      changedFee = false;
      throw const ApiException(
          'Les frais ont changé. Vérifiez le nouveau devis.',
          statusCode: 400);
    }
    return {
      'status': pending ? 'PENDING' : 'SUCCESS',
      'reference': 'MBG-MER-TEST',
      'metadata': {'receiptId': 'receipt'}
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  const request = {
    'merchantPhone': '+243000000000',
    'amount': 5.0,
    'currency': 'CDF',
    'method': 'QR'
  };

  test('a lost response reuses the confirmed fee and the same payment key',
      () async {
    final api = _MerchantApi()..loseResponse = true;
    final session = MerchantPaymentSession();
    await session.prepare(api, request);
    await expectLater(session.pay(api), throwsA(isA<ApiException>()));
    await session.prepare(api, request);
    expect((await session.pay(api))['status'], 'SUCCESS');
    expect(
        api.requests
            .where((r) => r['path'].toString().endsWith('merchant-quote')),
        hasLength(1));
    final payments = api.requests
        .where((r) => r['path'].toString().endsWith('merchant-pay'))
        .toList();
    expect(payments[0], payments[1]);
    expect(payments[0]['expectedFee'], 1.25);
    expect(payments[0]['merchantId'], 'merchant-verified');
    expect(payments[0]['idempotencyKey'].toString(),
        matches(RegExp(r'^[a-f0-9]{32}$')));
  });

  test('changed amount or rejected old fee requires a new quote and a new key',
      () async {
    final api = _MerchantApi();
    final session = MerchantPaymentSession();
    await session.prepare(api, request);
    await session.pay(api);
    final firstKey = api.requests.last['idempotencyKey'];
    await session.prepare(api, {...request, 'amount': 6.0});
    api.changedFee = true;
    await expectLater(session.pay(api), throwsA(isA<ApiException>()));
    expect(api.requests.last['idempotencyKey'], isNot(firstKey));
    final rejectedKey = api.requests.last['idempotencyKey'];
    await session.prepare(api, {...request, 'amount': 6.0});
    await session.pay(api);
    expect(api.requests.last['idempotencyKey'], isNot(rejectedKey));
  });

  test('an unconfirmed provider state cannot be displayed as payment success',
      () async {
    final api = _MerchantApi()..pending = true;
    final session = MerchantPaymentSession();
    await session.prepare(api, request);
    await expectLater(session.pay(api), throwsStateError);
  });

  testWidgets(
      'QR confirmation uses the verified merchant and includes fees; cancellation never pays',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final api = _MerchantApi();
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: MaterialApp(
            home: Builder(
                builder: (context) => Scaffold(
                        body: TextButton(
                      onPressed: () => routeQrResult(
                          context,
                          const QrScanResult(
                              phone: '+243000000000',
                              name: 'Nom dans le QR',
                              role: QrRole.merchant,
                              amount: 5)),
                      child: const Text('Scanner'),
                    ))))));
    await tester.tap(find.text('Scanner'));
    await tester.pumpAndSettle();
    final buttons = find.byType(ElevatedButton);
    await tester.tap(buttons.last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Boutique vérifiée'), findsOneWidget);
    expect(find.text('Frais'), findsOneWidget);
    expect(find.text('Total débité'), findsOneWidget);
    await tester.tap(find.text('Annuler').last);
    await tester.pumpAndSettle();
    expect(
        api.requests
            .where((r) => r['path'].toString().endsWith('merchant-pay')),
        isEmpty);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
