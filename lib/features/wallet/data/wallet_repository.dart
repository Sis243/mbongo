import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/dio_client.dart';
import '../domain/wallet_state.dart';

final walletRepositoryProvider = Provider<WalletRepository>((ref) {
  return WalletRepository(ref.read(dioClientProvider));
});

class WalletRepository {
  final DioClient _client;
  const WalletRepository(this._client);

  Future<WalletData> fetchWallet() async {
    final walletResp = await _client.get('/wallet/me');
    final id = walletResp['id']?.toString();
    final owner = walletResp['userId']?.toString();
    if (owner == null || owner.isEmpty) {
      throw const ApiException('Identité du portefeuille indisponible');
    }
    if (id == null || id.isEmpty) {
      throw const ApiException('Portefeuille indisponible');
    }
    List<TxEntry> transactions = [];
    var transactionsKnown = true;
    try {
      final txResp = await _client.get('/transactions');
      final list = txResp['data'];
      if (list is! List) throw const ApiException('Historique indisponible');
      transactions = list
          .map((entry) =>
              TxEntry.fromMap(Map<String, dynamic>.from(entry as Map)))
          .toList();
    } catch (_) {
      transactionsKnown = false;
    }
    double? readAmount(dynamic value) =>
        value is num && value.isFinite ? value.toDouble() : null;
    final list = walletResp['balances'];
    final balances = list is List
        ? list
            .whereType<Map>()
            .map((item) => Map<String, dynamic>.from(item))
            .toList()
        : <Map<String, dynamic>>[];
    double? readPocket(String currency) {
      for (final item in balances) {
        if (item['currency'] == currency) return readAmount(item['balance']);
      }
      return currency == 'CDF' && walletResp['currency'] == 'CDF'
          ? readAmount(walletResp['balance'])
          : currency == 'USD'
              ? readAmount(walletResp['usdBalance'])
              : null;
    }

    final cdf = readPocket('CDF');
    final usd = readPocket('USD');
    return WalletData(
        id: id,
        balance: cdf ?? 0,
        balanceKnown: cdf != null,
        currency: 'CDF',
        extraBalances: [
          {'currency': 'USD', 'balance': usd}
        ],
        transactions: transactions,
        transactionsKnown: transactionsKnown,
        ownerId: owner,
        asOf: DateTime.now());
  }

  Future<List<TxEntry>> fetchLedger() async {
    final resp = await _client.get('/wallet/me/ledger');
    final list = resp['data'];
    if (list is! List) return [];
    return list
        .map((e) => TxEntry.fromMap(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchCashAgents() async {
    final resp = await _client.get('/transactions/cash-agents');
    final list = resp['data'];
    if (list is! List) return [];
    return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<List<Map<String, dynamic>>> fetchCurrencies() async {
    final resp = await _client.get('/merchant/currencies');
    final list = resp['data'];
    if (list is! List) return [];
    return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<Map<String, dynamic>> transfer({
    required String receiverPhone,
    required double amount,
    required String description,
    String currency = 'CDF',
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/transfer', {
        'receiverPhone': receiverPhone,
        'amount': amount,
        'description': description,
        'currency': currency,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> deposit({
    required double amount,
    required String source,
    required String description,
    String? agentId,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/deposit', {
        'amount': amount,
        'source': source,
        'description': description,
        if (agentId != null) 'agentId': agentId,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> withdraw({
    required double amount,
    required String channel,
    required String reference,
    String? phone,
    String? agentId,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/withdraw', {
        'amount': amount,
        'channel': channel,
        'reference': reference,
        if (phone != null) 'phone': phone,
        if (agentId != null) 'agentId': agentId,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> buyAirtime({
    required String operatorName,
    required String phone,
    required double amount,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/airtime', {
        'operatorName': operatorName,
        'phone': phone,
        'amount': amount,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> payTv({
    required String providerName,
    required String subscriberId,
    required String bouquetName,
    required double amount,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/tv', {
        'providerName': providerName,
        'subscriberId': subscriberId,
        'bouquetName': bouquetName,
        'amount': amount,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> exchange({
    required String fromCurrency,
    required String toCurrency,
    required double amount,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/exchange', {
        'fromCurrency': fromCurrency,
        'toCurrency': toCurrency,
        'amount': amount,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> payMerchant({
    required String merchant,
    required double amount,
    required String method,
    String? terminalLabel,
    String? location,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/merchant-pay', {
        'merchant': merchant,
        'amount': amount,
        'method': method,
        if (terminalLabel != null) 'terminalLabel': terminalLabel,
        if (location != null) 'location': location,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> transferInternational({
    required String beneficiary,
    required String country,
    required double amount,
    required String reason,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/transfer-international', {
        'beneficiary': beneficiary,
        'country': country,
        'amount': amount,
        'reason': reason,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<Map<String, dynamic>> requestMoney({
    required double amount,
    String currency = 'CDF',
    String? targetPhone,
    String? targetId,
    String? reason,
    String? channel,
    String? idempotencyKey,
  }) =>
      _client.post('/transactions/request-money', {
        'amount': amount,
        'currency': currency,
        if (targetPhone != null) 'targetPhone': targetPhone,
        if (targetId != null) 'targetId': targetId,
        if (reason != null) 'reason': reason,
        if (channel != null) 'channel': channel,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      });

  Future<List<Map<String, dynamic>>> fetchPendingApprovals() async {
    final resp = await _client.get('/transactions/pending-approvals');
    final list = resp['data'] ?? resp;
    if (list is! List) return [];
    return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<Map<String, dynamic>> approveRequest(String id,
          {double? expectedFee}) =>
      _client.post('/transactions/$id/approve',
          {if (expectedFee != null) 'expectedFee': expectedFee});

  Future<Map<String, dynamic>> rejectRequest(String id) =>
      _client.post('/transactions/$id/reject', {});
}
