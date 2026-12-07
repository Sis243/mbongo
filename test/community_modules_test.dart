import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/utils/money.dart';
import 'package:mbongo/screens/tontine/tontine_screen.dart';
import 'package:mbongo/screens/savings/savings_screen.dart';
import 'package:mbongo/screens/appro/approvals_screen.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';

class _Wallet extends WalletNotifier {
  int refreshes = 0;
  @override
  Future<WalletData?> build() async => const WalletData(
      id: 'wallet', balance: 5000, currency: 'CDF', transactions: []);
  @override
  Future<void> refresh() async {
    refreshes++;
  }
}

class _Api implements DioClient {
  final calls = <Map<String, dynamic>>[];
  List<Map<String, dynamic>> approvals = [];
  @override
  Future<Map<String, dynamic>> get(String path) async =>
      path.startsWith('/tontines/invitation/')
          ? {
              'name': 'Groupe fictif',
              'percentFee': 1,
              'fixedFee': 0,
              'currency': 'CDF'
            }
          : {
              'data': path == '/transactions/pending-approvals' ? approvals : []
            };
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    calls.add({'path': path, ...body});
    return {'ok': true};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets(
      'request payment needs confirmation and refreshes the wallet after approval',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final api = _Api()
      ..approvals = [
        {
          'id': 'request',
          'status': 'PENDING',
          'amount': 1.5,
          'fee': 0.01,
          'currency': 'USD',
          'requesterName': 'Marie',
          'reason': 'Projet'
        }
      ];
    final wallet = _Wallet();
    await tester.pumpWidget(ProviderScope(overrides: [
      dioClientProvider.overrideWithValue(api),
      walletProvider.overrideWith(() => wallet)
    ], child: const MaterialApp(home: ApprovalsScreen())));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(find.text('Approuver'));
    await tester.tap(find.text('Approuver'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Payer cette demande ?'), findsOneWidget);
    expect(api.calls, isEmpty);
    await tester.tap(find.text('Annuler'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls, isEmpty);
    await tester.tap(find.text('Approuver'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Confirmer le paiement'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls.single['path'], '/transactions/request/approve');
    expect(api.calls.single['expectedFee'], 0.01);
    expect(wallet.refreshes, 1);
    expect(find.text('PAYÉE'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  test(
      'French monetary input preserves cents and rejects ambiguous or nonfinite amounts',
      () {
    expect(Money.parse('1,50'), 1.5);
    expect(Money.parse('1\u202f500,25'), 1500.25);
    expect(Money.parse('0.01'), .01);
    for (final value in ['NaN', 'Infinity', '-5', '0', '1,234', '1.2.3']) {
      expect(Money.parse(value), isNull, reason: value);
    }
  });

  testWidgets(
      'join validation works on a small screen with the keyboard visible',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetViewInsets);
    final api = _Api();
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: const MaterialApp(home: TontineScreen())));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Créer / Rejoindre'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Rejoindre').first);
    await tester.pumpAndSettle();
    tester.view.viewInsets = const FakeViewPadding(bottom: 280);
    await tester.pumpAndSettle();
    final field = find.widgetWithText(TextFormField, 'Ex: AB1C2D');
    await tester.enterText(field, 'ab1c2d');
    final validate = find.widgetWithText(ElevatedButton, 'Rejoindre');
    expect(validate.hitTestable(), findsOneWidget);
    await tester.tap(validate);
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.calls, isEmpty);
    expect(find.text('Frais du cycle Likelemba'), findsOneWidget);
    await tester.tap(find.text('Accepter les frais'));
    await tester.pumpAndSettle();
    expect(api.calls.single, {
      'path': '/tontines/join',
      'inviteCode': 'AB1C2D',
      'acceptedFeePercent': 1,
      'acceptedFixedFee': 0
    });
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'USD savings goal accepts French decimal cents instead of requiring 500 USD',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final api = _Api();
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: const MaterialApp(home: SavingsScreen())));
    await tester.pumpAndSettle();
    // Empty-state creation uses the same form as the list action.
    final add = find.byIcon(Icons.add_rounded);
    await tester.tap(add.first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(0), 'Mon projet');
    await tester.enterText(find.byType(TextField).at(1), '1,50');
    await tester.tap(find.byType(DropdownButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('USD').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text("Créer l'objectif"));
    await tester.tap(find.text("Créer l'objectif"));
    await tester.pumpAndSettle();
    expect(api.calls.single['targetAmount'], 1.5);
    expect(api.calls.single['currency'], 'USD');
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
