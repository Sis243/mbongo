import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/screens/exchange_rates/exchange_rates_screen.dart';

class _Wallet extends WalletNotifier {
  @override
  Future<WalletData?> build() async => const WalletData(id: 'wallet', balance: 5000, currency: 'CDF', transactions: []);
}
class _Api implements DioClient {
  @override
  Future<Map<String, dynamic>> get(String path) async => {'data': [
    {'code': 'CDF', 'rate': 2250, 'name': 'Franc congolais', 'rateLabel': '1 USD = 2250 CDF'},
    {'code': 'USD', 'rate': 1, 'name': 'Dollar', 'rateLabel': '1 USD = 1 USD'},
  ]};
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
void main() {
  testWidgets('reference calculator converts 2250 FC to 1 USD and 1 USD to 2250 FC', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(ProviderScope(overrides: [dioClientProvider.overrideWithValue(_Api()), walletProvider.overrideWith(_Wallet.new)], child: const MaterialApp(home: ExchangeRatesScreen())));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(find.byType(TextField));
    await tester.enterText(find.byType(TextField), '2250'); await tester.pump();
    expect(find.text('1.0000 USD'), findsOneWidget);
    await tester.ensureVisible(find.byIcon(Icons.swap_horiz_rounded).last);
    await tester.tap(find.byIcon(Icons.swap_horiz_rounded).last); await tester.pump();
    await tester.enterText(find.byType(TextField), '1'); await tester.pump();
    expect(find.text('2250.0000 CDF'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
