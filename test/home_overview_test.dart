import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/models/service_item.dart';
import 'package:mbongo/widgets/home/home_overview.dart';
import 'package:mbongo/core/theme/app_theme.dart';
import 'package:mbongo/core/theme/mbongo_theme.dart';

void main() {
  for (final dark in [false, true]) {
    testWidgets(
        'Home layout ${dark ? 'dark' : 'light'}: balance privacy and service actions',
        (tester) async {
      final font = File(
          'C:/src/flutter/bin/cache/artifacts/material_fonts/roboto-regular.ttf');
      if (font.existsSync()) {
        final loader = FontLoader('PreviewRoboto')
          ..addFont(Future.value(ByteData.sublistView(font.readAsBytesSync())));
        await loader.load();
      }
      final icons = File(
          'C:/src/flutter/bin/cache/artifacts/material_fonts/materialicons-regular.otf');
      if (icons.existsSync()) {
        await (FontLoader('MaterialIcons')
              ..addFont(
                  Future.value(ByteData.sublistView(icons.readAsBytesSync()))))
            .load();
      }
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      String? selected;
      final key = GlobalKey();
      MbongoThemeController.setDarkMode(dark);
      await tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(darkMode: dark).copyWith(
              textTheme: AppTheme.light(darkMode: dark)
                  .textTheme
                  .apply(fontFamily: 'PreviewRoboto')),
          home: RepaintBoundary(
              key: key,
              child: Scaffold(
                  body: SafeArea(
                      child: HomeOverview(
                name: 'Marie Mukendi',
                balance: 125000,
                usdBalance: 42.5,
                currency: 'CDF',
                loading: false,
                unreadCount: 2,
                services: [
                  ServiceItem(title: 'Envoyer', icon: Icons.north_east),
                  ServiceItem(
                      title: 'Demander', icon: Icons.request_quote_outlined),
                  ServiceItem(title: 'Changer', icon: Icons.currency_exchange),
                  ServiceItem(
                      title: 'Mes cartes', icon: Icons.credit_card_outlined),
                  ServiceItem(title: 'Unites', icon: Icons.phone_android),
                  ServiceItem(
                      title: 'Factures', icon: Icons.receipt_long_outlined),
                  ServiceItem(title: 'Épargne', icon: Icons.savings_outlined),
                ],
                transactions: const [
                  {
                    'label': 'Reçu de Patrick',
                    'amount': 25000,
                    'currency': 'CDF',
                    'isCredit': true
                  },
                  {
                    'label': 'Paiement chez Mama Marché',
                    'amount': 8500,
                    'currency': 'CDF',
                    'isCredit': false
                  },
                ],
                onRefresh: () async {},
                onService: (value) => selected = value,
                onHistory: () {},
                onNotifications: () {},
                onMenu: () {},
              ))))));
      await tester.pumpAndSettle();
      await tester.runAsync(() => precacheImage(
          const AssetImage('assets/icon/mbongo.png'),
          tester.element(find.byType(HomeOverview))));
      await tester.pump();
      expect(find.text('125 000,00'), findsOneWidget);
      expect(find.text('42,50'), findsOneWidget);
      expect(tester.takeException(), isNull);
      // Export the actual Flutter render for visual review, without a device or Firebase.
      final boundary =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final screenshot = await boundary.toImage(pixelRatio: 1);
        final bytes =
            await screenshot.toByteData(format: ui.ImageByteFormat.png);
        final file =
            File('build/qa/currencies-mobile-home-${dark ? 'dark' : 'light'}.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        screenshot.dispose();
      });
      await tester.tap(find.byTooltip('Masquer les soldes'));
      await tester.pump();
      expect(find.text('125 000,00'), findsNothing);
      expect(find.text('••••••'), findsNWidgets(2));
      await tester.tap(find.text('Envoyer'));
      expect(selected, 'Envoyer');
      // Small viewport + accessibility text scaling must remain usable.
      tester.view.physicalSize = const Size(320, 700);
      tester.platformDispatcher.textScaleFactorTestValue = 1.4;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
