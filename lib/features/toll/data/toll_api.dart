import 'dart:convert';
import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final tollApiProvider = Provider<TollApi>((ref) => TollApi());

class TollApiFailure implements Exception {
  final String message;
  final int? status;
  const TollApiFailure(this.message, [this.status]);
  @override
  String toString() => message;
}

/// Separate transport and credentials: never uses a customer/merchant JWT.
class TollApi {
  static const _sessionKey = 'mbongo_toll_session';
  final FlutterSecureStorage storage;
  final Dio _dio;
  final bool configured;
  String? _token;
  bool get hasSession => _token != null && _token!.isNotEmpty;
  TollApi(
      {String endpoint = const String.fromEnvironment('TOLL_API_URL',
          defaultValue: 'https://mbongo-backend.vercel.app'),
      this.storage = const FlutterSecureStorage(),
      Dio? client})
      : configured = allowedEndpoint(endpoint),
        _dio = client ??
            Dio(BaseOptions(
                baseUrl: endpoint.isEmpty ? 'http://127.0.0.1' : endpoint,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 20),
                followRedirects: false,
                maxRedirects: 0));

  static bool allowedEndpoint(String endpoint) {
    final u = Uri.tryParse(endpoint);
    if (u == null ||
        !['http', 'https'].contains(u.scheme) ||
        u.userInfo.isNotEmpty ||
        u.hasQuery ||
        u.hasFragment ||
        !['', '/'].contains(u.path)) {
      return false;
    }
    if (u.host == 'mbongo-backend.vercel.app' &&
        u.scheme == 'https' &&
        u.port == 443) {
      return true;
    }
    if (['127.0.0.1', 'localhost', '::1'].contains(u.host)) return true;
    final parts = u.host.split('.').map(int.tryParse).toList();
    if (parts.length != 4 || parts.any((n) => n == null || n < 0 || n > 255)) {
      return false;
    }
    return parts[0] == 10 ||
        (parts[0] == 192 && parts[1] == 168) ||
        (parts[0] == 172 && parts[1]! >= 16 && parts[1]! <= 31);
  }

  Future<void> restore() async {
    _token = await storage.read(key: _sessionKey);
  }

  bool get isPlatform =>
      Uri.tryParse(_dio.options.baseUrl)?.host == 'mbongo-backend.vercel.app';

  Future<Map<String, dynamic>> call(String path,
      {Map<String, dynamic>? body, bool authenticated = true}) async {
    if (!configured) {
      throw const TollApiFailure(
          'L’espace Péage n’est pas configuré dans cet environnement.');
    }
    try {
      final response = await _dio.request<dynamic>('/toll/$path',
          data: body,
          options: Options(
              method: body == null ? 'GET' : 'POST',
              headers: authenticated && _token != null
                  ? {'Authorization': 'Bearer $_token'}
                  : {}));
      return Map<String, dynamic>.from(response.data as Map);
    } on DioException catch (e) {
      final status = e.response?.statusCode;
      if (status == 401) {
        _token = null;
        await storage.delete(key: _sessionKey);
      }
      final data = e.response?.data;
      throw TollApiFailure(
          data is Map && data['message'] is String
              ? data['message'] as String
              : status != null
                  ? 'Demande refusée. Vérifiez les champs et votre habilitation.'
                  : 'Résultat réseau indisponible. Vérifiez la tentative existante avant tout nouvel encaissement.',
          status);
    }
  }

  Future<void> login(String phone, String password) async {
    final r = await call('auth/login',
        body: {'phone': phone, 'password': password}, authenticated: false);
    _token = r['accessToken'] as String;
    await storage.write(key: _sessionKey, value: _token);
  }

  Future<void> changePassword(String current, String next) async {
    final r = await call('auth/password',
        body: {'currentPassword': current, 'newPassword': next});
    _token = r['accessToken'] as String;
    await storage.write(key: _sessionKey, value: _token);
  }

  Future<void> logout() async {
    try {
      await call('auth/logout', body: {});
    } finally {
      _token = null;
      await storage.delete(key: _sessionKey);
    }
  }

  String key() => base64UrlEncode(
          List<int>.generate(24, (_) => Random.secure().nextInt(256)))
      .replaceAll('=', '');
  Future<void> savePending(String operatorId, String key) =>
      storage.write(key: 'mbongo_toll_pending_$operatorId', value: key);
  Future<String?> pending(String operatorId) =>
      storage.read(key: 'mbongo_toll_pending_$operatorId');
  Future<void> clearPending(String operatorId) =>
      storage.delete(key: 'mbongo_toll_pending_$operatorId');
}

String tollMoney(dynamic value, String currency) {
  final parts = value.toString().split('.');
  final whole =
      parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  return '$whole,${(parts.length > 1 ? parts[1] : '00').padRight(2, '0')} $currency';
}
