import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/services/api_service.dart';
import 'package:mbongo/features/notifications/presentation/notifications_provider.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/screens/main_shell.dart';

class _TestAuthNotifier extends AuthNotifier {
  @override
  Future<AppUser?> build() async {
    return const AppUser(
      id: 'user-test',
      name: 'Client Test',
      phone: '0990000000',
      wallet: WalletInfo(id: 'wallet-test', balance: 20000, currency: 'CDF'),
    );
  }
}

class _TestWalletNotifier extends WalletNotifier {
  @override
  Future<void> refresh() async {}
  @override
  Future<WalletData?> build() async {
    return const WalletData(
      id: 'wallet-test',
      ownerId: 'user-test',
      balance: 20000,
      currency: 'CDF',
      transactions: [],
    );
  }
}

class _TestApiClient implements DioClient {
  @override
  Future<Map<String, dynamic>> get(String path) async => {
        'roles': ['CLIENT'],
        'data': <dynamic>[],
        'accounts': <dynamic>[],
        'transactions': <dynamic>[],
        'isMerchant': false,
        'unread': 0,
      };

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('MBONGO app smoke test', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    final client = _TestApiClient();
    ApiService.setClientForTesting(client);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith(_TestAuthNotifier.new),
          walletProvider.overrideWith(_TestWalletNotifier.new),
          dioClientProvider.overrideWithValue(client),
          unreadCountProvider.overrideWithValue(0),
        ],
        child: const MaterialApp(home: MainShell()),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Soldes disponibles'), findsOneWidget);
    expect(find.byKey(const ValueKey('balance-CDF')), findsOneWidget);
    expect(find.byKey(const ValueKey('balance-USD')), findsOneWidget);
    expect(find.text('Accueil'), findsWidgets);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 2));
  });
}
