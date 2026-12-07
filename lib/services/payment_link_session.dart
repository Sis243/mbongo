import 'dart:math';
import '../core/api/dio_client.dart';

String? paymentLinkId(String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null) return null;
  const publicHost = String.fromEnvironment('MBONGO_PAYMENT_LINK_HOST',
      defaultValue: 'mbongo-backend.vercel.app');
  final custom =
      uri.scheme == 'mbongo' && uri.host == 'mbongo.app' && uri.path == '/pay';
  final web =
      uri.scheme == 'https' && {'mbongo.app', publicHost}.contains(uri.host);
  if (!custom && !web) return null;
  final id = uri.path == '/pay'
      ? uri.queryParameters['id']
      : web && uri.pathSegments.length == 2 && uri.pathSegments.first == 'pay'
          ? uri.pathSegments[1]
          : null;
  return id != null && RegExp(r'^[a-zA-Z0-9-]{1,80}$').hasMatch(id) ? id : null;
}

class PaymentLinkSession {
  final String id;
  PaymentLinkSession(this.id);
  Map<String, dynamic>? _quote;
  String? _key;
  Future<Map<String, dynamic>> prepare(DioClient client,
      {bool refresh = false}) async {
    if (_quote != null && !refresh) return _quote!;
    final quote = await client.get('/payment-links/$id/checkout');
    if (quote['settled'] != true &&
        (quote['fee'] is! num ||
            quote['total'] is! num ||
            quote['amount'] is! num ||
            quote['receiverId'] is! String)) {
      throw StateError('Devis de paiement incomplet.');
    }
    final unchanged = _quote != null &&
        ['fee', 'amount', 'currency', 'receiverId']
            .every((field) => _quote![field] == quote[field]);
    _quote = quote;
    if (!unchanged) {
      _key = List.generate(16, (_) => Random.secure().nextInt(256))
          .map((v) => v.toRadixString(16).padLeft(2, '0'))
          .join();
    }
    return quote;
  }

  Future<Map<String, dynamic>> pay(DioClient client) async {
    final quote = _quote;
    if (quote == null || quote['settled'] == true) {
      throw StateError('Consultez le devis avant de payer.');
    }
    try {
      final result = await client.post('/payment-links/$id/pay', {
        'expectedFee': quote['fee'],
        'expectedAmount': quote['amount'],
        'expectedCurrency': quote['currency'],
        'expectedReceiverId': quote['receiverId'],
        'idempotencyKey': _key,
      });
      if (result['status'] != 'SUCCESS') {
        throw StateError('Paiement non confirmé. Vérifiez cette tentative.');
      }
      return result;
    } on ApiException catch (error) {
      if (error.statusCode == 400 &&
          error.message.contains('Le devis a changé')) {
        _quote = null;
        _key = null;
      }
      rethrow;
    }
  }
}
