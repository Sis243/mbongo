import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/screens/wallet/wallet_screen.dart';
import 'package:mbongo/screens/withdraw/withdraw_screen.dart';
import 'package:mbongo/screens/withdrawal_code/withdrawal_code_screen.dart';
import 'package:mbongo/services/api_service.dart';
import 'package:mbongo/widgets/wallet/withdraw_portfolio_picker.dart';

class _Client implements DioClient {
  Map<String, dynamic>? withdrawalBody;
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    if (path == '/transactions/withdrawal-code/quote') {
      return {
        'amount': body['amount'],
        'currency': body['currency'],
        'fee': 0.25,
        'total': (body['amount'] as num) + 0.25,
      };
    }
    expect(path, '/transactions/withdrawal-code/generate');
    expect(body['expectedFee'], 0.25);
    expect(body['idempotencyKey'], isNotEmpty);
    withdrawalBody = body;
    return {
      'status': 'PENDING',
      'fee': 0.25,
      'total': (body['amount'] as num) + 0.25,
      'code': '123456',
      'amount': body['amount'],
      'currency': body['currency'],
      'expiresAt':
          DateTime.now().add(const Duration(hours: 2)).toIso8601String()
    };
  }

  @override
  Future<Map<String, dynamic>> get(String path) async {
    if (path == '/kyc/me') return {'status': 'APPROVED'};
    return {
      'data': [
        {
          'id': 'agent',
          'code': 'AG-DEMO',
          'name': 'Agent fictif',
          'phone': '+243000000002',
          'dailyCashInLimit': 5000000,
          'dailyCashOutLimit': 5000000
        }
      ]
    };
  }

  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Auth extends AuthNotifier {
  @override
  Future<AppUser?> build() async => const AppUser(
      id: 'client',
      name: 'Client fictif',
      phone: '+243000000001',
      wallet: WalletInfo(id: 'wallet', balance: 125000, currency: 'CDF'));
}

class _Wallet extends WalletNotifier {
  @override
  Future<WalletData?> build() async => const WalletData(
          id: 'wallet',
          ownerId: 'client',
          balance: 125000,
          currency: 'CDF',
          extraBalances: [
            {'currency': 'USD', 'balance': 42.5}
          ],
          transactions: []);
  @override
  Future<void> refresh() async {}
}

Future<_Client> _pumpScreen(WidgetTester tester, Widget screen) async {
  final f = File(
      'C:/src/flutter/bin/cache/artifacts/material_fonts/roboto-regular.ttf');
  if (f.existsSync()) {
    await (FontLoader('TestRoboto')
          ..addFont(Future.value(ByteData.sublistView(f.readAsBytesSync()))))
        .load();
  }
  final client = _Client();
  await tester.pumpWidget(ProviderScope(
      overrides: [
        dioClientProvider.overrideWithValue(client),
        authProvider.overrideWith(_Auth.new),
        walletProvider.overrideWith(_Wallet.new)
      ],
      child: MaterialApp(
          theme: ThemeData(fontFamily: 'TestRoboto'), home: screen)));
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 150));
  }
  return client;
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues(
        {'mb_bio_phone': '000', 'mb_bio_pin': '1234'});
    ApiService.setClientForTesting(_Client());
  });
  tearDown(() => ApiService.setClientForTesting(DioClient(AppStorage())));
  testWidgets(
      'both wallets stay visible and an unknown USD balance is never a zero',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: WithdrawPortfolioPicker(
                wallet: const WalletData(
                    id: 'wallet',
                    balance: 125000,
                    currency: 'CDF',
                    transactions: []),
                selectedCurrency: null,
                onChanged: (_) {}))));
    expect(find.text('CDF'), findsOneWidget);
    expect(find.text('USD'), findsOneWidget);
    expect(find.text('Solde indisponible'), findsOneWidget);
    expect(
        tester
            .widget<OutlinedButton>(
                find.byKey(const ValueKey('withdraw-portfolio-USD')))
            .onPressed,
        isNull);
  });
  testWidgets('Wallet USD -> Retirer preserves USD and the USD balance',
      (tester) async {
    await _pumpScreen(tester, const WalletScreen());
    await tester.ensureVisible(find.byType(DropdownButton<String>));
    await tester.tap(find.byType(DropdownButton<String>));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('USD').last);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(find.text('Retirer'));
    await tester.pump();
    await tester.tap(find.text('Retirer'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(find.byType(WithdrawScreen), findsOneWidget);
    expect(
        tester
            .widget<WithdrawPortfolioPicker>(
                find.byType(WithdrawPortfolioPicker))
            .selectedCurrency,
        'USD');
    expect(
        find.byKey(const ValueKey('withdraw-portfolio-CDF')), findsOneWidget);
    expect(
        find.byKey(const ValueKey('withdraw-portfolio-USD')), findsOneWidget);
    expect(find.textContaining('42,50'), findsWidgets);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
      'changing to USD clears the old amount and passes USD to the agent code',
      (tester) async {
    final api =
        await _pumpScreen(tester, const WithdrawScreen(initialCurrency: 'CDF'));
    final amount = find.widgetWithText(TextField, 'Montant (CDF)');
    await tester.scrollUntilVisible(amount, 300,
        scrollable: find.byType(Scrollable).first);
    await tester.enterText(amount, '2300');
    await tester.scrollUntilVisible(
        find.byKey(const ValueKey('withdraw-portfolio-USD')), -300,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.byKey(const ValueKey('withdraw-portfolio-USD')));
    await tester.pump(const Duration(milliseconds: 300));
    final usdAmount = find.widgetWithText(TextField, 'Montant (USD)');
    await tester.scrollUntilVisible(usdAmount, 300,
        scrollable: find.byType(Scrollable).first);
    expect(tester.widget<TextField>(usdAmount).controller!.text, '');
    await tester.ensureVisible(usdAmount);
    await tester.enterText(usdAmount, '1,25');
    await tester.scrollUntilVisible(
        find.byKey(const ValueKey('cash-agent-agent')), 250,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.byKey(const ValueKey('cash-agent-agent')));
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.scrollUntilVisible(find.text('Valider le retrait'), 250,
        scrollable: find.byType(Scrollable).first);
    await tester.pump(const Duration(milliseconds: 600));
    await tester.ensureVisible(find.text('Valider le retrait'));
    await tester.pump(const Duration(milliseconds: 200));
    await tester.tap(find.text('Valider le retrait'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(WithdrawalCodeScreen), findsOneWidget,
        reason: tester
            .widgetList<Text>(find.byType(Text))
            .map((x) => x.data)
            .whereType<String>()
            .join(' | '));
    final code =
        tester.widget<WithdrawalCodeScreen>(find.byType(WithdrawalCodeScreen));
    expect(code.currency, 'USD');
    expect(code.initialAmount, 1.25);
    expect(code.agent?.id, 'agent');
    await tester.ensureVisible(find.text('Générer le code'));
    await tester.tap(find.text('Générer le code'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.enterText(
        find.widgetWithText(TextField, 'Code PIN de confirmation'), '1234');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.ensureVisible(find.text('Confirmer'));
    await tester.pump();
    await tester.tap(find.text('Confirmer'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.withdrawalBody, containsPair('amount', 1.25));
    expect(api.withdrawalBody, containsPair('currency', 'USD'));
    expect(api.withdrawalBody, containsPair('agentId', 'agent'));
    expect(api.withdrawalBody, containsPair('expectedFee', 0.25));
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
