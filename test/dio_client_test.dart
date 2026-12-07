import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';

class _MemoryStorage implements AppStorage {
  String? access = 'access-1';
  String? refresh = 'refresh-1';
  @override
  Future<String?> getAccessToken() async => access;
  @override
  Future<String?> getRefreshToken() async => refresh;
  @override
  Future<void> saveTokens(
      {required String accessToken, required String refreshToken}) async {
    access = accessToken;
    refresh = refreshToken;
  }

  @override
  Future<void> clearSession() async {
    access = null;
    refresh = null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Adapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions) respond;
  _Adapter(this.respond);
  @override
  Future<ResponseBody> fetch(RequestOptions options,
          Stream<Uint8List>? requestStream, Future<void>? cancelFuture) =>
      respond(options);
  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object body, int status) =>
    ResponseBody.fromString(jsonEncode(body), status, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType]
    });

void main() {
  test(
      'two consecutive expirations preserve the rotated refresh token and parse nested tokens',
      () async {
    final storage = _MemoryStorage();
    final sentRefreshTokens = <String>[];
    var generation = 1;
    var expire = true;
    final client = DioClient(storage, adapter: _Adapter((options) async {
      if (options.path == '/auth/refresh') {
        sentRefreshTokens.add((options.data as Map)['refreshToken'] as String);
        generation++;
        return _json({
          'user': {},
          'tokens': {
            'accessToken': 'access-$generation',
            'refreshToken': 'refresh-$generation'
          }
        }, 200);
      }
      if (expire) {
        expire = false;
        return _json({'message': 'Expired'}, 401);
      }
      expect(options.headers['Authorization'], 'Bearer access-$generation');
      return _json({'balance': 100}, 200);
    }));
    await expectLater(client.get('/wallet/me'), completion({'balance': 100}));
    expire = true;
    await expectLater(client.get('/wallet/me'), completion({'balance': 100}));
    expect(sentRefreshTokens, ['refresh-1', 'refresh-2']);
    expect(storage.refresh, 'refresh-3');
  });

  test('a payment failure is not automatically replayed', () async {
    var calls = 0;
    final client = DioClient(_MemoryStorage(), adapter: _Adapter((_) async {
      calls++;
      return _json({'message': 'Unavailable'}, 503);
    }));
    await expectLater(client.post('/transactions/transfer', {'amount': 100}),
        throwsA(isA<ApiException>()));
    expect(calls, 1);
  });

  test('an invalid login does not try to refresh a previous session', () async {
    var calls = 0;
    final client = DioClient(_MemoryStorage(), adapter: _Adapter((_) async {
      calls++;
      return _json({'message': 'Invalid PIN'}, 401);
    }));
    await expectLater(
        client.post('/auth/login', {'phone': 'local', 'pin': '0000'},
            auth: false),
        throwsA(isA<ApiException>()));
    expect(calls, 1);
  });
}
