import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';

class _User extends AuthNotifier {
  @override
  Future<AppUser?> build() async => const AppUser(
      id: 'user-b',
      name: 'Client B',
      phone: '000000000',
      wallet: WalletInfo(id: 'wallet-b', balance: 125, currency: 'CDF'));
}

class _OfflineApi implements DioClient {
  @override
  Future<Map<String, dynamic>> get(String path) async =>
      throw const ApiException('Offline');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('wallet cache belongs to the signed-in user, never to another account',
      () async {
    SharedPreferences.setMockInitialValues({
      'mbongo_wallet_cache':
          jsonEncode({'id': 'legacy-other-user', 'balance': 999999}),
      'mbongo_wallet_cache_v2_user-a':
          jsonEncode({'id': 'wallet-a', 'balance': 80000}),
      'mbongo_wallet_cache_v2_user-b':
          jsonEncode({'id': 'wallet-b', 'balance': 125, 'currency': 'CDF'}),
    });
    final container = ProviderContainer(overrides: [
      authProvider.overrideWith(_User.new),
      dioClientProvider.overrideWithValue(_OfflineApi())
    ]);
    addTearDown(container.dispose);
    await container.read(authProvider.future);
    final wallet = await container.read(walletProvider.future);
    expect(wallet?.id, 'wallet-b');
    expect(wallet?.balance, 125);
    expect(wallet?.fromCache, isTrue);
  });
}
