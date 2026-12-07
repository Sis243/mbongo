import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/services/api_service.dart';
import 'package:mbongo/services/update_service.dart';
import 'package:mbongo/widgets/common/app_update_gate.dart';

class _Auth extends AuthNotifier {
  @override
  Future<AppUser?> build() async => null;
  void beginSignIn() => state = const AsyncLoading();
  void signIn() => state = const AsyncData(AppUser(
      id: 'fixture',
      name: 'Fixture',
      phone: '0990000000',
      wallet: WalletInfo(id: 'fixture-wallet', balance: 0, currency: 'CDF')));
}

class _VersionApi implements DioClient {
  final Future<Map<String, dynamic>> Function() response;
  final paths = <String>[];
  _VersionApi(this.response);
  @override
  Future<Map<String, dynamic>> get(String path) {
    paths.add(path);
    return response();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Map<String, dynamic> manifest({String version = '1.0.7', int? build = 8}) => {
      'latestVersion': version,
      'buildNumber': build,
      'forceUpdate': false,
      'downloadUrl':
          'https://mbongo-landing.vercel.app/downloads/mbongo-$version.apk',
    };

UpdateInfo offer({bool forced = false, String version = '1.0.7'}) => UpdateInfo(
      hasUpdate: true,
      forceUpdate: forced,
      latestVersion: version,
      buildNumber: 8,
      downloadUrl:
          'https://mbongo-landing.vercel.app/downloads/mbongo-$version.apk',
    );
const current =
    UpdateInfo(hasUpdate: false, forceUpdate: false, latestVersion: '1.0.6');

Future<ProviderContainer> mountGate(WidgetTester tester, UpdateCheck check,
    {UpdateLauncher? launch,
    Duration interval = Duration.zero,
    bool enabled = true,
    ValueNotifier<bool>? routeReady,
    double textScale = 1}) async {
  final nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ProviderScope(
      overrides: [
        authProvider.overrideWith(_Auth.new),
        appUpdateCheckProvider.overrideWithValue(check),
        appUpdateLauncherProvider
            .overrideWithValue(launch ?? (_) async => true),
      ],
      child: RepaintBoundary(
          key: const ValueKey('update-qa'),
          child: MaterialApp(
              theme: ThemeData(
                  fontFamily:
                      const String.fromEnvironment('UPDATE_QA_SCREENSHOT_PATH')
                              .isEmpty
                          ? null
                          : 'UpdateQA'),
              navigatorKey: nav,
              builder: (context, child) => MediaQuery(
                  data: MediaQuery.of(context)
                      .copyWith(textScaler: TextScaler.linear(textScale)),
                  child: AppUpdateGate(
                      navigatorKey: nav,
                      enabled: enabled,
                      checkInterval: interval,
                      navigation: routeReady,
                      canPrompt:
                          routeReady == null ? null : () => routeReady.value,
                      child: child!)),
              home: const Scaffold(body: Text('Application disponible'))))));
  await tester.pump();
  await tester.pumpAndSettle();
  return ProviderScope.containerOf(tester.element(find.byType(AppUpdateGate)));
}

Future<void> resume(WidgetTester tester) async {
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  await tester.pump();
  await tester.pumpAndSettle();
}

void main() {
  test('compares semantic versions, build numbers and never offers a downgrade',
      () {
    UpdateInfo parse(
            Map<String, dynamic> data, String installed, String build) =>
        UpdateInfo.fromResponse(data,
            currentVersion: installed, currentBuild: build);
    expect(parse(manifest(version: '1.0.10'), '1.0.9', '7').hasUpdate, isTrue);
    expect(parse(manifest(version: '1.0.6', build: 8), '1.0.6', '7').hasUpdate,
        isTrue);
    expect(parse(manifest(version: '1.0.6', build: 7), '1.0.6', '7').hasUpdate,
        isFalse);
    expect(parse(manifest(version: '1.0.5', build: 99), '1.0.6', '7').hasUpdate,
        isFalse);
    expect(
        parse(manifest(version: 'invalid'), '1.0.6', '7').hasUpdate, isFalse);
    expect(parse(manifest(build: null), '1.0.6', '7').hasUpdate, isTrue);
  });

  test('rejects insecure, foreign, credential-bearing and mismatched APK links',
      () {
    for (final url in [
      'http://mbongo-landing.vercel.app/downloads/mbongo-1.0.7.apk',
      'https://example.invalid/downloads/mbongo-1.0.7.apk',
      'https://mbongo-landing.vercel.app.evil.invalid/downloads/mbongo-1.0.7.apk',
      'https://user@mbongo-landing.vercel.app/downloads/mbongo-1.0.7.apk',
      'https://mbongo-landing.vercel.app/downloads/mbongo-1.0.6.apk',
      'https://mbongo-landing.vercel.app:444/downloads/mbongo-1.0.7.apk'
    ]) {
      final data = manifest()..['downloadUrl'] = url;
      expect(
          UpdateInfo.fromResponse(data,
                  currentVersion: '1.0.6', currentBuild: '7')
              .hasUpdate,
          isFalse,
          reason: url);
    }
  });

  test('uses the installed package and the actual public version endpoint',
      () async {
    PackageInfo.setMockInitialValues(
        appName: 'MBONGO',
        packageName: 'com.mbongo.app',
        version: '1.0.6',
        buildNumber: '7',
        buildSignature: 'fixture');
    final api = _VersionApi(() async => manifest());
    ApiService.setClientForTesting(api);
    final result = await UpdateService.checkForUpdate();
    expect(result.hasUpdate, isTrue);
    expect(api.paths, ['/app/version']);
    expect(result.downloadUri!.host, 'mbongo-landing.vercel.app');
  });

  testWidgets('checks on startup and login without repeating the same offer',
      (tester) async {
    var calls = 0;
    final container = await mountGate(
        tester, () async => ++calls == 1 ? current : offer(),
        interval: const Duration(minutes: 5));
    expect(calls, 1);
    expect(find.text('Mise à jour disponible'), findsNothing);
    (container.read(authProvider.notifier) as _Auth).signIn();
    await tester.pumpAndSettle();
    expect(calls, 2);
    expect(find.text('Mise à jour disponible'), findsOneWidget);
    await tester.tap(find.text('Plus tard'));
    await tester.pumpAndSettle();
    await resume(tester);
    expect(calls, 2);
    expect(find.text('Mise à jour disponible'), findsNothing);
  });

  testWidgets(
      'checks on resume, deduplicates prompts and offers a later release',
      (tester) async {
    var version = '1.0.7';
    var calls = 0;
    await mountGate(tester, () async {
      calls++;
      return offer(version: version);
    });
    await tester.tap(find.text('Plus tard'));
    await tester.pumpAndSettle();
    await resume(tester);
    expect(calls, 2);
    expect(find.text('Mise à jour disponible'), findsNothing);
    version = '1.0.8';
    await resume(tester);
    expect(find.text('Version 1.0.8'), findsOneWidget);
  });

  testWidgets('an offline check leaves the app usable and retries on resume',
      (tester) async {
    var calls = 0;
    await mountGate(tester, () async {
      if (++calls == 1) throw StateError('offline');
      return offer();
    }, interval: const Duration(minutes: 5));
    expect(find.text('Application disponible'), findsOneWidget);
    expect(find.text('Mise à jour disponible'), findsNothing);
    await resume(tester);
    expect(find.text('Mise à jour disponible'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'does not run overlapping checks or show updates while backgrounded',
      (tester) async {
    var calls = 0;
    final pending = Completer<UpdateInfo>();
    await mountGate(tester, () {
      calls++;
      return pending.future;
    });
    await resume(tester);
    expect(calls, 1);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    pending.complete(offer());
    await tester.pumpAndSettle();
    expect(find.text('Mise à jour disponible'), findsNothing);
    await resume(tester);
    expect(calls, 2);
    expect(find.text('Mise à jour disponible'), findsOneWidget);
  });

  testWidgets(
      'browser failure is visible and successful retry opens the official APK',
      (tester) async {
    final opened = <Uri>[];
    await mountGate(tester, () async => offer(), launch: (uri) async {
      opened.add(uri);
      return opened.length > 1;
    });
    await tester.tap(find.text('Mettre à jour'));
    await tester.pumpAndSettle();
    expect(find.text('Impossible d’ouvrir le téléchargement. Réessayez.'),
        findsOneWidget);
    await tester.tap(find.text('Mettre à jour'));
    await tester.pumpAndSettle();
    expect(opened.last.toString(), manifest()['downloadUrl']);
    expect(find.text('Mise à jour disponible'), findsNothing);
  });

  testWidgets(
      'mandatory dialog stays after browser launch and cannot be dismissed',
      (tester) async {
    await mountGate(tester, () async => offer(forced: true));
    expect(find.text('Plus tard'), findsNothing);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mettre à jour'));
    await tester.pumpAndSettle();
    expect(find.text('Mise à jour disponible'), findsOneWidget);
  });

  testWidgets('no Android APK check on a disabled platform', (tester) async {
    var calls = 0;
    await mountGate(tester, () async {
      calls++;
      return offer();
    }, enabled: false);
    await resume(tester);
    expect(calls, 0);
  });

  testWidgets('a response during sign-in waits for authentication to finish',
      (tester) async {
    final pending = Completer<UpdateInfo>();
    var calls = 0;
    final container = await mountGate(tester, () {
      calls++;
      return calls == 1 ? pending.future : Future.value(offer());
    });
    final auth = container.read(authProvider.notifier) as _Auth;
    auth.beginSignIn();
    pending.complete(offer());
    await tester.pumpAndSettle();
    expect(find.text('Mise à jour disponible'), findsNothing);
    auth.signIn();
    await tester.pumpAndSettle();
    expect(calls, 2);
    expect(find.text('Mise à jour disponible'), findsOneWidget);
  });

  testWidgets('waits for splash or onboarding navigation before checking',
      (tester) async {
    final ready = ValueNotifier(false);
    addTearDown(ready.dispose);
    var calls = 0;
    await mountGate(tester, () async {
      calls++;
      return offer();
    }, routeReady: ready);
    expect(calls, 0);
    expect(find.text('Mise à jour disponible'), findsNothing);
    ready.value = true;
    await tester.pumpAndSettle();
    expect(calls, 1);
    expect(find.text('Mise à jour disponible'), findsOneWidget);
  });

  testWidgets('dialog fits a small screen with enlarged text', (tester) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    const screenshot = String.fromEnvironment('UPDATE_QA_SCREENSHOT_PATH');
    if (screenshot.isNotEmpty) {
      await tester.runAsync(() async {
        final bytes = await File('C:/Windows/Fonts/segoeui.ttf').readAsBytes();
        final loader = FontLoader('UpdateQA')
          ..addFont(Future.value(ByteData.sublistView(bytes)));
        await loader.load();
      });
    }
    await mountGate(tester, () async => offer(), textScale: 1.4);
    expect(find.text('Mettre à jour'), findsOneWidget);
    expect(tester.takeException(), isNull);
    if (screenshot.isNotEmpty) {
      final boundary = tester.renderObject<RenderRepaintBoundary>(
          find.byKey(const ValueKey('update-qa')));
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 1);
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        await File(screenshot).writeAsBytes(data!.buffer.asUint8List());
        image.dispose();
      });
    }
  });
}
