import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api/dio_client.dart';

final fcmServiceProvider = Provider<FcmService>((ref) {
  final client = ref.read(dioClientProvider);
  final service = FcmService(saveToken: (token) async {
    await client.patch('/users/me/push-token', {'token': token});
  });
  ref.onDispose(service.dispose);
  return service;
});

/// Serializes registration so a late refresh cannot overwrite a newer account.
class PushTokenRegistration {
  PushTokenRegistration(this.saveToken);
  final Future<void> Function(String) saveToken;
  String? _userId;
  String? _registered;
  int _generation = 0;
  Future<void> _pending = Future.value();

  void bindUser(String? userId) {
    if (_userId == userId) return;
    _userId = userId;
    _generation++;
    _registered = null;
  }

  Future<void> register(String token) {
    final userId = _userId;
    final generation = _generation;
    if (userId == null || token.isEmpty) return Future.value();
    _pending = _pending.then((_) async {
      if (_generation != generation ||
          _userId != userId ||
          _registered == token) {
        return;
      }
      try {
        await saveToken(token);
        if (_generation == generation) _registered = token;
      } catch (_) {
        // Retry on the next resume/refresh; never block login.
      }
    });
    return _pending;
  }
}

class FcmService {
  FcmService({required Future<void> Function(String) saveToken})
      : _registration = PushTokenRegistration(saveToken);

  final PushTokenRegistration _registration;
  final FirebaseMessaging _messaging = FirebaseMessaging.instance;
  StreamSubscription<String>? _refresh;
  String? _userId;

  void bindUser(String? userId) {
    _userId = userId;
    _registration.bindUser(userId);
    _refresh ??= _messaging.onTokenRefresh.listen(
      (token) => _registration.register(token),
      onError: (Object _) {},
    );
    if (userId != null) unawaited(syncCurrentToken(requestPermission: true));
  }

  Future<void> syncCurrentToken({bool requestPermission = false}) async {
    final userId = _userId;
    if (userId == null) return;
    try {
      if (requestPermission) {
        await _messaging.requestPermission(
            alert: true, badge: true, sound: true);
      }
      final token =
          await _messaging.getToken().timeout(const Duration(seconds: 8));
      if (_userId == userId && token != null) {
        await _registration.register(token);
      }
    } catch (_) {
      // Offline or missing Google Play Services must not prevent app use.
    }
  }

  void dispose() {
    _userId = null;
    _registration.bindUser(null);
    unawaited(_refresh?.cancel());
  }
}
