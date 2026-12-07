import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/widgets/cards/wallet_card.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/screens/exchange/exchange_money_screen.dart';

class _Wallet extends WalletNotifier {
  @override
  Future<WalletData?> build() async => const WalletData(
      id: 'wallet', balance: 5000, currency: 'CDF', transactions: []);
}

class _QuoteApi implements DioClient {
  final calls = <String>[];
  @override
  Future<Map<String, dynamic>> get(String path) async =>
      {'buyRate': 2000, 'sellRate': 2000};
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    calls.add(path);
    return {'rate': 2500, 'cdfAmount': 5000, 'usdAmount': 2};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _BothWallet extends WalletNotifier {
  @override
  Future<WalletData?> build() async => const WalletData(id: 'wallet', balance: 125000, currency: 'CDF', transactions: [], extraBalances: [{'currency': 'USD', 'balance': 42.5}]);
}

void main() {
  for (final knownUsd in [true, false]) {
    testWidgets('exchange shows the actual selected source pocket: USD known=$knownUsd', (tester) async {
      SharedPreferences.setMockInitialValues({});
      await tester.pumpWidget(ProviderScope(overrides: [dioClientProvider.overrideWithValue(_QuoteApi()), walletProvider.overrideWith(knownUsd ? _BothWallet.new : _Wallet.new)], child: const MaterialApp(home: ExchangeMoneyScreen())));
      await tester.pump(const Duration(milliseconds: 400));
      await tester.scrollUntilVisible(find.byIcon(Icons.swap_horiz_rounded), 200, scrollable: find.byType(Scrollable).first);
      await tester.pump(const Duration(milliseconds: 400));
      await tester.tap(find.byIcon(Icons.swap_horiz_rounded)); await tester.pump();
      tester.state<ScrollableState>(find.byType(Scrollable).first).position.jumpTo(0);
      await tester.pump();
      if (knownUsd) {
        final card = tester.widget<WalletCard>(find.byType(WalletCard));
        expect(card.wallet.currency, 'USD'); expect(card.wallet.balance, 42.5);
      } else {
        expect(find.byType(WalletCard), findsNothing);
        expect(find.text('Solde source USD indisponible'), findsOneWidget);
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  testWidgets(
      'exchange confirmation uses a fresh server quote and cancellation never settles',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final api = _QuoteApi();
    await tester.pumpWidget(ProviderScope(overrides: [
      dioClientProvider.overrideWithValue(api),
      walletProvider.overrideWith(_Wallet.new)
    ], child: const MaterialApp(home: ExchangeMoneyScreen())));
    // This legacy secondary screen has continuous decorative animations.
    // Advance the transition explicitly instead of waiting for all animations to stop.
    await tester.pump(const Duration(milliseconds: 400));
    await tester.enterText(find.byType(TextField).first, '5000');
    final submit = find.text("Valider l'echange");
    await tester.scrollUntilVisible(submit, 300,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(submit);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('1 USD = 2500.0 CDF'), findsOneWidget);
    expect(find.text('Vous recevez'), findsOneWidget);
    expect(api.calls, ['/exchange/quote']);
    await tester.tap(find.text('Annuler'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls, ['/exchange/quote']);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
