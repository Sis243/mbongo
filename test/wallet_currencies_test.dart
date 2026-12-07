import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/screens/home_screen.dart';
import 'package:mbongo/features/notifications/presentation/notifications_provider.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/wallet/data/wallet_repository.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/widgets/wallet/wallet_balances_panel.dart';

class _Api implements DioClient {
  final Map<String, dynamic> wallet;
  final bool historyFails;
  _Api(this.wallet, {this.historyFails = false});
  @override
  Future<Map<String, dynamic>> get(String path) async {
    if (path == '/wallet/me') return wallet;
    if (historyFails) throw const ApiException('Offline');
    return {'data': <dynamic>[]};
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
class _User extends AuthNotifier {
  void switchTo(String id) { state = AsyncData(AppUser(id: id, name: id, phone: "000", wallet: const WalletInfo(id: "w", balance: 0, currency: "CDF"))); }
  @override
  Future<AppUser?> build() async => const AppUser(id: 'a', name: 'A', phone: '000', wallet: WalletInfo(id: 'w', balance: 0, currency: 'CDF'));
}
class _PendingRepository extends WalletRepository {
  _PendingRepository() : super(_Api({}));
  final pending = <Completer<WalletData>>[];
  @override
  Future<WalletData> fetchWallet() {
    final result = Completer<WalletData>(); pending.add(result); return result.future;
  }
}
WalletData data(double cdf, double usd) => WalletData(id: 'w', ownerId: 'a', balance: cdf, currency: 'CDF', transactions: [], extraBalances: [{'currency': 'USD', 'balance': usd}]);

void main() {
  for (final pair in [[125000, 42.5], [0, 15], [8000, 0]]) {
    test('API preserves real independent pockets $pair', () async {
      final wallet = await WalletRepository(_Api({'id': 'w', 'userId': 'a', 'currency': 'CDF', 'balance': pair[0], 'usdBalance': pair[1]})).fetchWallet();
      expect(wallet.balanceFor('CDF'), pair[0]); expect(wallet.balanceFor('USD'), pair[1]);
    });
  }
  test('missing pocket is unknown; failed history does not discard balances', () async {
    final wallet = await WalletRepository(_Api({'id': 'w', 'userId': 'a', 'currency': 'CDF', 'balance': 8000}, historyFails: true)).fetchWallet();
    expect(wallet.balanceFor('CDF'), 8000); expect(wallet.balanceFor('USD'), isNull);
    expect(wallet.transactionsKnown, false); expect(wallet.incomingFor('CDF'), isNull);
  });
  test('malformed transaction does not invent a zero', () {
    expect(() => TxEntry.fromMap({'id': 'bad'}), throwsFormatException);
  });
  test('newer refresh wins in state and persisted cache', () async {
    SharedPreferences.setMockInitialValues({});
    final repo = _PendingRepository();
    final container = ProviderContainer(overrides: [authProvider.overrideWith(_User.new), walletRepositoryProvider.overrideWithValue(repo)]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    final initial = container.read(walletProvider.future);
    await Future<void>.delayed(Duration.zero);
    repo.pending[0].complete(data(125000, 42.5)); await initial;
    final old = container.read(walletProvider.notifier).refresh();
    final fresh = container.read(walletProvider.notifier).refresh();
    repo.pending[2].complete(data(8000, 15)); await fresh;
    repo.pending[1].complete(data(999999, 999)); await old;
    expect(container.read(walletProvider).value?.balanceFor('CDF'), 8000);
    expect(container.read(walletProvider).value?.balanceFor('USD'), 15);
    await Future<void>.delayed(Duration.zero);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('mbongo_wallet_cache_v2_a'), contains('8000'));
    expect(prefs.getString('mbongo_wallet_cache_v2_a'), isNot(contains('999999')));
  });
  testWidgets('home hides the old account while the next wallet is loading', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final repo = _PendingRepository();
    final container = ProviderContainer(overrides: [authProvider.overrideWith(_User.new), walletRepositoryProvider.overrideWithValue(repo), unreadCountProvider.overrideWithValue(0)]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const MaterialApp(home: Scaffold(body: HomeScreen()))));
    await tester.pump();
    repo.pending.first.complete(data(125000, 42.5));
    await tester.pump(); await tester.pump();
    expect(find.text('125 000,00'), findsOneWidget);
    (container.read(authProvider.notifier) as _User).switchTo('b');
    await tester.pump(); await tester.pump();
    expect(find.text('125 000,00'), findsNothing); expect(find.text('42,50'), findsNothing);
    repo.pending.last.complete(const WalletData(id: 'wb', ownerId: 'b', balance: 0, currency: 'CDF', transactions: [], extraBalances: [{'currency': 'USD', 'balance': 15}]));
    await tester.pump(); await tester.pump();
    expect(find.text('15,00'), findsOneWidget); expect(find.text('0,00'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  for (final pair in <List<double?>>[[0, 15], [8000, 0], [null, null], [999999999999, 99999999.99]]) {
    testWidgets('compact enlarged panel preserves pockets $pair', (tester) async {
      tester.view.physicalSize = const Size(320, 900); tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize); addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(MaterialApp(home: MediaQuery(data: const MediaQueryData(textScaler: TextScaler.linear(1.4)), child: Scaffold(body: SingleChildScrollView(child: WalletBalancesPanel(cdfBalance: pair[0], usdBalance: pair[1], visible: true, loading: false, onToggleVisibility: () {}))))));
      expect(tester.takeException(), isNull);
      expect(find.text('CDF'), findsOneWidget); expect(find.text('USD'), findsOneWidget);
      if (pair[0] == null) expect(find.text('Solde indisponible'), findsNWidgets(2));
      if (pair[1] == 0) expect(find.text('0,00'), findsOneWidget);
    });
  }
}
