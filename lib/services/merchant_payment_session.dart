import 'dart:convert';
import 'dart:math';

import '../core/api/dio_client.dart';

/// Keeps the confirmed quote and payment key when a response is lost.
class MerchantPaymentSession {
  String? _signature;
  Map<String, dynamic>? _quote;
  Map<String, dynamic>? _payment;

  Future<Map<String, dynamic>> prepare(
      DioClient client, Map<String, dynamic> request) async {
    final signature = jsonEncode(request);
    if (_signature == signature && _quote != null) return _quote!;
    final quote = await client.post('/transactions/merchant-quote', request);
    final fee = quote['fee'];
    if (fee is! num ||
        quote['total'] is! num ||
        quote['merchantId'] is! String) {
      throw StateError('Devis marchand incomplet. Réessayez.');
    }
    _signature = signature;
    _quote = quote;
    _payment = {
      ...request,
      'merchantId': quote['merchantId'],
      'expectedFee': fee,
      'idempotencyKey': List.generate(16, (_) => Random.secure().nextInt(256))
          .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
          .join(),
    };
    return quote;
  }

  Future<Map<String, dynamic>> pay(DioClient client) async {
    final payment = _payment;
    if (payment == null) throw StateError('Confirmez un devis avant de payer.');
    try {
      final result = await client.post('/transactions/merchant-pay', payment);
      if (result['status'] != 'SUCCESS' || result['reference'] is! String) {
        throw StateError(
            'Paiement non confirmé. Réessayez pour vérifier son état.');
      }
      return result;
    } on ApiException catch (error) {
      if (error.statusCode == 400 &&
          error.toString().contains('frais ont changé')) {
        _signature = null;
        _quote = null;
        _payment = null;
      }
      rethrow;
    }
  }
}
