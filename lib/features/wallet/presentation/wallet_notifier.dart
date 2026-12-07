import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../data/wallet_repository.dart';
import '../domain/wallet_state.dart';
import '../../auth/presentation/auth_notifier.dart';

// Incrémenté par le handler FCM quand une notif de crédit/débit arrive.
// WalletNotifier le surveille via ref.watch → refresh automatique.
final walletFcmRefreshProvider = StateProvider<int>((ref) => 0);

final walletProvider = AsyncNotifierProvider<WalletNotifier, WalletData?>(
  WalletNotifier.new,
);

String _cacheKey(String userId) => 'mbongo_wallet_cache_v2_$userId';

// Types FCM qui déclenchent un refresh du solde
const walletRefreshFcmTypes = {
  'DEPOSIT_SUCCESS',
  'TRANSFER_RECEIVED',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'TRANSFER_SUCCESS',
  'WITHDRAWAL_SUCCESS',
  'AIRTIME_SUCCESS',
  'KYC_APPROVED',
  'ADMIN_CREDIT',
};

class WalletNotifier extends AsyncNotifier<WalletData?> {
  int _refreshVersion = 0;
  @override
  Future<WalletData?> build() async {
    // Surveille le trigger FCM — rebuilde quand incrémenté
    ref.watch(walletFcmRefreshProvider);
    final generation = ++_refreshVersion;
    final userId = ref.watch(authProvider).valueOrNull?.id;
    if (userId == null) return null;

    try {
      final data = await ref
          .read(walletRepositoryProvider)
          .fetchWallet()
          .timeout(const Duration(seconds: 8));
      if (data.ownerId != null && data.ownerId != userId) throw StateError('Portefeuille appartenant à un autre compte');
      unawaited(_saveCache(data, userId, generation));
      return data;
    } catch (error, stack) {
      final cached = await _loadCache(userId);
      if (cached != null) return cached;
      Error.throwWithStackTrace(error, stack);
    }
  }

  Future<void> refresh() async {
    final generation = ++_refreshVersion;
    final userId = ref.read(authProvider).valueOrNull?.id;
    if (userId == null) {
      state = const AsyncData(null);
      return;
    }
    state = const AsyncLoading();
    try {
      final data = await ref
          .read(walletRepositoryProvider)
          .fetchWallet()
          .timeout(const Duration(seconds: 8));
      if (data.ownerId != null && data.ownerId != userId) throw StateError('Portefeuille appartenant à un autre compte');
      unawaited(_saveCache(data, userId, generation));
      if (generation == _refreshVersion && ref.read(authProvider).valueOrNull?.id == userId) {
        state = AsyncData(data);
      }
    } catch (error, stack) {
      final cached = await _loadCache(userId);
      if (generation == _refreshVersion && ref.read(authProvider).valueOrNull?.id == userId) {
        state = cached == null ? AsyncError(error, stack) : AsyncData(cached);
      }
    }
  }

  // Optimistic debit — met à jour le solde localement avant confirmation serveur
  void optimisticDebit(double amount, {required String currency}) {
    final current = state.valueOrNull;
    final available = current?.balanceFor(currency);
    if (current == null || available == null || !amount.isFinite || amount <= 0 || available < amount) return;
    final after = double.parse((available - amount).toStringAsFixed(2));
    if (currency == current.currency) {
      state = AsyncData(current.copyWith(balance: after));
    } else {
      state = AsyncData(current.copyWith(extraBalances: current.extraBalances.map((item) => item['currency'] == currency ? {...item, 'balance': after} : item).toList()));
    }
  }

  // Ajoute une transaction locale immédiatement (optimistic)
  void addLocalTransaction(TxEntry tx) {
    final current = state.valueOrNull;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(transactions: [tx, ...current.transactions]),
    );
  }

  // ── Cache SharedPreferences ───────────────────────────────────────────────

  Future<void> _saveCache(WalletData data, String userId, int generation) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final json = jsonEncode({
        'id': data.id,
        'balance': data.balance,
        'currency': data.currency,
        'transactions': data.transactions.map((t) => t.toMap()).toList(),
        'extraBalances': data.extraBalances,
        'balanceKnown': data.balanceKnown,
        'transactionsKnown': data.transactionsKnown,
        'ownerId': userId,
        'asOf': data.asOf?.toIso8601String(),
      });
      if (generation == _refreshVersion && ref.read(authProvider).valueOrNull?.id == userId) await prefs.setString(_cacheKey(userId), json);
    } catch (_) {}
  }

  Future<WalletData?> _loadCache(String userId) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey(userId));
      if (raw == null) return null;
      final m = jsonDecode(raw) as Map<String, dynamic>;
      if (m['ownerId'] != null && m['ownerId'] != userId) return null;
      final txList = (m['transactions'] as List?)
              ?.map((e) => TxEntry.fromMap(Map<String, dynamic>.from(e as Map)))
              .toList() ??
          [];
      final extra = (m['extraBalances'] as List?)
              ?.map((e) => Map<String, dynamic>.from(e as Map))
              .toList() ??
          [];
      return WalletData(
        id: m['id']?.toString() ?? '',
        balance: ((m['balance'] ?? 0) as num).toDouble(),
        currency: m['currency']?.toString() ?? 'CDF',
        transactions: txList,
        extraBalances: extra,
        fromCache: true,
        balanceKnown: m['balanceKnown'] != false && m['balance'] is num && (m['balance'] as num).isFinite,
        transactionsKnown: m['transactionsKnown'] != false && m['transactions'] is List,
        ownerId: userId,
        asOf: DateTime.tryParse(m['asOf']?.toString() ?? ''),
      );
    } catch (_) {
      return null;
    }
  }
}

// ignore: prefer_void_to_null
void unawaited(Future<void> future) {}
