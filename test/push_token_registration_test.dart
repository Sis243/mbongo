import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/services/fcm_service.dart';

void main() {
  test('registers refreshed tokens and suppresses duplicate saves', () async {
    final saved = <String>[];
    final registration =
        PushTokenRegistration((token) async => saved.add(token));
    await registration.register('signed-out');
    registration.bindUser('alice');
    await registration.register('first');
    await registration.register('first');
    await registration.register('refreshed');
    expect(saved, ['first', 'refreshed']);
  });

  test('retries a failed registration on the next synchronization', () async {
    var attempts = 0;
    final registration = PushTokenRegistration((token) async {
      if (++attempts == 1) throw StateError('offline');
    })
      ..bindUser('alice');
    await registration.register('token');
    await registration.register('token');
    expect(attempts, 2);
  });

  test('drops queued old-account work when the device changes account',
      () async {
    final started = Completer<void>();
    final release = Completer<void>();
    final saved = <String>[];
    final registration = PushTokenRegistration((token) async {
      saved.add(token);
      if (token == 'in-flight') {
        started.complete();
        await release.future;
      }
    })
      ..bindUser('alice');
    final first = registration.register('in-flight');
    await started.future;
    final stale = registration.register('stale');
    registration.bindUser('bob');
    final current = registration.register('current');
    release.complete();
    await Future.wait([first, stale, current]);
    expect(saved, ['in-flight', 'current']);
  });

  test('registers the same device for a new account and skips signed-out work',
      () async {
    final saved = <String>[];
    final registration =
        PushTokenRegistration((token) async => saved.add(token));
    registration.bindUser('alice');
    await registration.register('device');
    registration.bindUser(null);
    await registration.register('signed-out');
    registration.bindUser('bob');
    await registration.register('device');
    expect(saved, ['device', 'device']);
  });
}
