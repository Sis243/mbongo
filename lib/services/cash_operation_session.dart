import 'dart:convert';
import 'dart:math';

import '../core/api/dio_client.dart';

/// Keeps the accepted tariff and operation key when a response is lost.
class CashOperationSession {
  String? _signature;
  Map<String, dynamic>? _quote;
  Map<String, dynamic>? _payment;

  Future<Map<String, dynamic>> prepare(
      DioClient client, String quotePath, Map<String, dynamic> request) async {
    final signature = jsonEncode([quotePath, request]);
    if (_signature == signature && _quote != null) return _quote!;
    final quote = Map<String, dynamic>.from(await client.post(quotePath, {
      'amount': request['amount'],
      'currency': request['currency'],
    }));
    if (quote['fee'] is! num ||
        quote['total'] is! num ||
        quote['amount'] != request['amount'] ||
        quote['currency'] != request['currency']) {
      throw StateError('Devis incomplet. Réessayez.');
    }
    _signature = signature;
    _quote = quote;
    _payment = {
      ...request,
      'expectedFee': quote['fee'],
      'idempotencyKey': List.generate(16, (_) => Random.secure().nextInt(256))
          .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
          .join(),
    };
    return quote;
  }

  Future<Map<String, dynamic>> submit(DioClient client, String path) async {
    if (_payment == null) {
      throw StateError('Confirmez les frais avant de poursuivre.');
    }
    try {
      return Map<String, dynamic>.from(await client.post(path, _payment!));
    } on ApiException catch (error) {
      // A rejected quote did not create an operation; allow a fresh tariff.
      if (error.statusCode == 400 &&
          error.toString().contains('Confirmez les frais')) {
        reset();
      }
      rethrow;
    }
  }

  void reset() {
    _signature = null;
    _quote = null;
    _payment = null;
  }
}
