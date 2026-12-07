import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/router/app_router.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/services/payment_link_session.dart';
import 'package:mbongo/services/initial_payment_link.dart';
import 'package:mbongo/screens/payment_links/payment_link_checkout_screen.dart';
import 'package:mbongo/screens/payment_links/payment_links_screen.dart';
import 'package:mbongo/screens/transfer/qr_scanner_screen.dart';

class _Api implements DioClient {
  final gets = <String>[];
  final posts = <(String, Map<String, dynamic>)>[];
  bool failCreate = false;
  bool lost = false;
  bool paid = false;
  final quote = <String, dynamic>{
    'id': 'link-qa',
    'title': 'Facture QA',
    'receiverName': 'Marie QA',
    'receiverId': 'owner',
    'amount': 1000,
    'currency': 'CDF',
    'fee': 10,
    'total': 1010,
    'settled': false
  };
  final receipt = <String, dynamic>{
    'status': 'SUCCESS',
    'amount': 1000,
    'currency': 'CDF',
    'fee': 10,
    'total': 1010,
    'reference': 'PL-QA',
    'replayed': false
  };
  @override
  Future<Map<String, dynamic>> get(String path) async {
    gets.add(path);
    if (path.endsWith('/my')) return {'links': []};
    if (path.endsWith('/checkout')) {
      return paid
          ? {
              'settled': true,
              'receipt': {...receipt, 'replayed': true}
            }
          : Map.of(quote);
    }
    throw StateError(path);
  }

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> data,
      {bool auth = true}) async {
    posts.add((path, Map.of(data)));
    if (path == '/payment-links') {
      if (failCreate) throw const ApiException('Création indisponible');
      return {
        'id': 'link-qa',
        'paymentUrl': 'mbongo://mbongo.app/pay?id=link-qa'
      };
    }
    if (lost) {
      lost = false;
      throw const ApiException('Réponse perdue');
    }
    paid = true;
    return Map.of(receipt);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Wallet extends WalletNotifier {
  @override
  Future<WalletData?> build() async => const WalletData(
      id: 'wallet', balance: 10000, currency: 'CDF', transactions: []);
  @override
  Future<void> refresh() async {}
}

class _Auth extends AuthNotifier {
  @override
  Future<AppUser?> build() async => null;
  void connect() => state = const AsyncData(AppUser(
      id: 'payer',
      phone: '+243000000002',
      name: 'QA',
      wallet: WalletInfo(id: 'wallet', balance: 10000, currency: 'CDF')));
}

Future<void> _pump(WidgetTester tester, _Api api, Widget screen) async {
  await tester.pumpWidget(ProviderScope(overrides: [
    dioClientProvider.overrideWithValue(api),
    walletProvider.overrideWith(_Wallet.new)
  ], child: MaterialApp(home: screen)));
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

Future<void> confirm(WidgetTester tester) async {
  await tester.enterText(
      find.widgetWithText(TextField, 'Code PIN de confirmation'), '1234');
  await tester.pump(const Duration(milliseconds: 400));
  await tester.ensureVisible(find.text('Confirmer'));
  await tester.pump(const Duration(milliseconds: 400));
  await tester.tap(find.text('Confirmer'));
  await tester.pump(const Duration(milliseconds: 400));
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues(
        {'mb_bio_phone': '000', 'mb_bio_pin': '1234'});
  });
  test(
      'links route by server ID only; legacy links and foreign hosts are refused',
      () {
    expect(paymentLinkId('mbongo://mbongo.app/pay?id=abc&amount=1&to=attacker'),
        'abc');
    expect(paymentLinkId('https://mbongo.app/pay?id=abc'), 'abc');
    expect(paymentLinkId('https://mbongo-backend.vercel.app/pay/abc'), 'abc');
    expect(paymentLinkId('https://attacker.invalid/pay?id=abc'), isNull);
    expect(paymentLinkId('https://mbongo.app/pay?to=123&amount=1'), isNull);
    expect(QrScanResult.parse('mbongo://mbongo.app/pay?id=abc')?.role,
        QrRole.paymentLink);
  });
  testWidgets('cold launch preserves the payment until authentication',
      (tester) async {
    InitialPaymentLink.location = '/pay?id=cold-link';
    addTearDown(() => InitialPaymentLink.location = null);
    final api = _Api();
    final container = ProviderContainer(overrides: [
      dioClientProvider.overrideWithValue(api),
      walletProvider.overrideWith(_Wallet.new),
      authProvider.overrideWith(_Auth.new),
    ]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    final router = container.read(routerProvider);
    await tester.pumpWidget(UncontrolledProviderScope(
        container: container, child: MaterialApp.router(routerConfig: router)));
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(router.routeInformationProvider.value.uri.path, '/auth/login');
    (container.read(authProvider.notifier) as _Auth).connect();
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(router.routeInformationProvider.value.uri.toString(),
        '/pay?id=cold-link');
    expect(api.gets.last, '/payment-links/cold-link/checkout');
    await tester.pumpWidget(const SizedBox.shrink());
    router.dispose();
  });
  test('lost payment response preserves exact consent and key', () async {
    final api = _Api()..lost = true;
    final session = PaymentLinkSession('link-qa');
    await session.prepare(api);
    await expectLater(session.pay(api), throwsA(isA<ApiException>()));
    final first = api.posts.last.$2;
    await session.prepare(api, refresh: true);
    await session.pay(api);
    expect(api.posts.last.$2, first);
    expect(first['expectedAmount'], 1000);
    expect(first['expectedFee'], 10);
    expect(first['expectedReceiverId'], 'owner');
    expect(first['idempotencyKey'], isNotEmpty);
  });
  testWidgets(
      'payer confirms recipient, amount, fee and total; cancellation sends no payment',
      (tester) async {
    final api = _Api();
    await _pump(
        tester, api, const PaymentLinkCheckoutScreen(linkId: 'link-qa'));
    await tester.tap(find.text('Payer depuis mon wallet'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Marie QA'), findsOneWidget);
    expect(find.text('Total débité'), findsOneWidget);
    await tester.ensureVisible(find.text('Annuler'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Annuler'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.posts, isEmpty);
    await tester.tap(find.text('Payer depuis mon wallet'));
    await tester.pump(const Duration(milliseconds: 400));
    await confirm(tester);
    expect(api.posts, hasLength(1));
    expect(api.posts.single.$2['expectedFee'], 10);
    expect(find.text('Paiement encaissé'), findsOneWidget);
    expect(find.text('Référence : PL-QA'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets('already paid link displays receipt without a payment button',
      (tester) async {
    final api = _Api()..paid = true;
    await _pump(
        tester, api, const PaymentLinkCheckoutScreen(linkId: 'link-qa'));
    expect(find.textContaining('Aucun nouveau débit'), findsOneWidget);
    expect(find.text('Payer depuis mon wallet'), findsNothing);
    expect(api.posts, isEmpty);
  });
  testWidgets('link creation failure never displays a shareable QR',
      (tester) async {
    final api = _Api()..failCreate = true;
    await _pump(tester, api, const PaymentLinksScreen());
    await tester.scrollUntilVisible(
        find.widgetWithText(TextField, 'Montant'), 300,
        scrollable: find.byType(Scrollable).first);
    await tester.enterText(find.byType(TextField).first, '1000');
    await tester.enterText(find.byType(TextField).last, 'Facture QA');
    await tester.ensureVisible(find.text('Generer le lien'));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Generer le lien'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Création indisponible'), findsOneWidget);
    expect(find.text('Copier'), findsNothing);
    api.failCreate = false;
    await tester.tap(find.text('Generer le lien'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('mbongo://mbongo.app/pay?id=link-qa'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Copier'), 200,
        scrollable: find.byType(Scrollable).first);
    expect(find.text('Copier'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('payment destination survives login redirect', (tester) async {
    final api = _Api();
    final container = ProviderContainer(overrides: [
      dioClientProvider.overrideWithValue(api),
      walletProvider.overrideWith(_Wallet.new),
      authProvider.overrideWith(_Auth.new)
    ]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    final router = container.read(routerProvider);
    router.go('/pay?id=link-qa');
    await tester.pumpWidget(UncontrolledProviderScope(
        container: container, child: MaterialApp.router(routerConfig: router)));
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(router.routeInformationProvider.value.uri.path, '/auth/login');
    (container.read(authProvider.notifier) as _Auth).connect();
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(router.routeInformationProvider.value.uri.path, '/pay');
    expect(router.routeInformationProvider.value.uri.queryParameters['id'],
        'link-qa');
    expect(find.byType(PaymentLinkCheckoutScreen), findsOneWidget);
    router.go('/pay?id=second-link');
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(api.gets.last, '/payment-links/second-link/checkout');
    await tester.pumpWidget(const SizedBox.shrink());
    router.dispose();
  });
  testWidgets('a USD link keeps USD and clears an amount entered in CDF',
      (tester) async {
    final api = _Api();
    await _pump(tester, api, const PaymentLinksScreen());
    final amount = find.widgetWithText(TextField, 'Montant');
    await tester.scrollUntilVisible(amount, 250,
        scrollable: find.byType(Scrollable).first);
    await tester.enterText(amount, '2300');
    final picker = find.byType(DropdownButtonFormField<String>);
    await tester.ensureVisible(picker);
    await tester.tap(picker);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('USD').last);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(amount);
    expect(tester.widget<TextField>(amount).controller!.text, '');
    await tester.enterText(amount, '1,25');
    await tester.enterText(
        find.widgetWithText(TextField, 'Motif'), 'Facture USD');
    await tester.ensureVisible(find.text('Generer le lien'));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Generer le lien'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.posts.single.$2['currency'], 'USD');
    expect(api.posts.single.$2['amount'], 1.25);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
