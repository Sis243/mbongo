import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/theme/mbongo_theme.dart';
import 'package:mbongo/screens/savings/savings_screen.dart';
import 'package:mbongo/screens/tontine/tontine_screen.dart';
import 'package:mbongo/screens/tv/tv_subscription_screen.dart';
import 'package:mbongo/widgets/common/service_brand.dart';

class _Client implements DioClient {
  @override
  Future<Map<String, dynamic>> get(String path) async {
    if (path == '/savings-goals') {
      return {
        'data': [
          {
            'id': 'travel',
            'name': 'Mon prochain voyage',
            'emoji': '✈️',
            'savedAmount': 320,
            'targetAmount': 800,
            'currency': 'USD',
            'status': 'ACTIVE'
          },
          {
            'id': 'school',
            'name': 'Rentrée scolaire',
            'emoji': '🎓',
            'savedAmount': 150000,
            'targetAmount': 300000,
            'currency': 'CDF',
            'status': 'ACTIVE'
          },
          {
            'id': 'complete',
            'name': 'Objectif atteint',
            'emoji': '🏠',
            'savedAmount': 50,
            'targetAmount': 50,
            'currency': 'USD',
            'status': 'COMPLETED'
          },
        ]
      };
    }
    return {
      'data': [
        {
          'id': 'circle',
          'name': 'Le cercle des amis',
          'emoji': '🤝',
          'amount': 50,
          'currency': 'USD',
          'status': 'ACTIVE',
          'memberCount': 5,
          'maxMembers': 5,
          'activeRound': {
            'roundNumber': 2,
            'collectedAmount': 180,
            'targetAmount': 250
          }
        },
        {
          'id': 'family',
          'name': 'Famille réunie',
          'emoji': '🏡',
          'amount': 10000,
          'currency': 'CDF',
          'status': 'PENDING',
          'memberCount': 3,
          'maxMembers': 6,
          'isCreator': true,
          'inviteCode': 'AB1234'
        },
      ]
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUpAll(() async {
    if (Platform.environment['MBONGO_CAPTURE_DESIGN'] == 'true') {
      final font = FontLoader('DesignSans')
        ..addFont(Future.value(ByteData.sublistView(
            await File('C:/Windows/Fonts/segoeui.ttf').readAsBytes())));
      await font.load();
      final icons = FontLoader('MaterialIcons')
        ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
      await icons.load();
    }
  });
  for (final dark in [true, false]) {
    for (final entry in <String, Widget>{
      'likelemba': const TontineScreen(),
      'savings': const SavingsScreen(),
      'tv': const TvSubscriptionScreen()
    }.entries) {
      testWidgets(
          '${entry.key} renders at 390px and remains usable at 320px, dark=$dark',
          (tester) async {
        final prior = MbongoThemeController.darkModeEnabled.value;
        MbongoThemeController.darkModeEnabled.value = dark;
        addTearDown(() => MbongoThemeController.darkModeEnabled.value = prior);
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.resetDevicePixelRatio);
        addTearDown(tester.view.resetPhysicalSize);
        final key = GlobalKey();
        Future<void> mount(double scale) async {
          await tester.pumpWidget(ProviderScope(
              overrides: [dioClientProvider.overrideWithValue(_Client())],
              child: RepaintBoundary(
                  key: key,
                  child: MaterialApp(
                      debugShowCheckedModeBanner: false,
                      theme: ThemeData(
                          fontFamily:
                              Platform.environment['MBONGO_CAPTURE_DESIGN'] ==
                                      'true'
                                  ? 'DesignSans'
                                  : null,
                          brightness: dark ? Brightness.dark : Brightness.light,
                          useMaterial3: true,
                          scaffoldBackgroundColor:
                              MbongoThemeController.current.shellBottom),
                      builder: (context, child) => MediaQuery(
                          data: MediaQuery.of(context)
                              .copyWith(textScaler: TextScaler.linear(scale)),
                          child: child!),
                      home: entry.value))));
          await tester.pumpAndSettle();
          if (entry.key == 'tv') {
            await tester.runAsync(() async {
              for (final asset in ServiceBrand.assets.values) {
                await precacheImage(AssetImage(asset), key.currentContext!);
              }
            });
            await tester.pumpAndSettle();
          }
          expect(tester.takeException(), isNull);
        }

        await mount(1);
        if (Platform.environment['MBONGO_CAPTURE_DESIGN'] == 'true') {
          await tester.runAsync(() async {
            final boundary =
                key.currentContext!.findRenderObject() as RenderRepaintBoundary;
            final picture = await boundary.toImage(pixelRatio: 2);
            final bytes =
                await picture.toByteData(format: ui.ImageByteFormat.png);
            await Directory('.qa/design').create(recursive: true);
            await File('.qa/design/${entry.key}-${dark ? 'dark' : 'light'}.png')
                .writeAsBytes(bytes!.buffer.asUint8List());
            picture.dispose();
          });
        }
        tester.view.physicalSize = const Size(320, 700);
        await mount(1.3);
        await tester.drag(find.byType(Scrollable).first, const Offset(0, -400));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        if (entry.key == 'savings') {
          await tester.scrollUntilVisible(
              find.text('Objectif atteint. Votre épargne reste disponible.'),
              180,
              scrollable: find.byType(Scrollable).first);
          expect(find.text('Retirer'), findsWidgets);
        }
      });
    }
  }
}
