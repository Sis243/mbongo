import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/theme/mbongo_theme.dart';
import 'package:mbongo/screens/onboarding_screen.dart';
import 'package:mbongo/screens/splash_screen.dart';
import 'package:mbongo/widgets/common/cadeco_brand.dart';

void main() {
  testWidgets('startup shows CADECO immediately outside the delayed title',
      (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
        const ProviderScope(child: MaterialApp(home: SplashScreen())));
    final brand = find.byKey(const ValueKey('splash-cadeco-brand'));
    expect(brand, findsOneWidget);
    expect(tester.widget<CadecoBrand>(brand).animate, isFalse);
    expect(find.text('Votre banque de proximité'), findsOneWidget);
    final fades = tester.widgetList<FadeTransition>(
        find.ancestor(of: brand, matching: find.byType(FadeTransition)));
    expect(fades.every((fade) => fade.opacity.value == 1), isTrue);
    expect(tester.getRect(brand).bottom, lessThanOrEqualTo(568));
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 3));
  });

  for (final dark in [true, false]) {
    testWidgets('all intro pages retain CADECO on small screens, dark=$dark',
        (tester) async {
      final previous = MbongoThemeController.darkModeEnabled.value;
      MbongoThemeController.darkModeEnabled.value = dark;
      addTearDown(() => MbongoThemeController.darkModeEnabled.value = previous);
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(1.3)),
          child: child!,
        ),
        home: const OnboardingScreen(),
      ));
      for (var page = 0; page < 5; page++) {
        final brand = find.byKey(const ValueKey('intro-cadeco-brand'));
        expect(brand, findsOneWidget);
        expect(tester.widget<CadecoBrand>(brand).color,
            dark ? Colors.white : const Color(0xFF0000AF));
        expect(find.text('Votre banque de proximité'), findsOneWidget);
        expect(tester.getRect(brand).bottom, lessThanOrEqualTo(568));
        expect(tester.takeException(), isNull);
        if (page < 4) {
          await tester.tap(find.text('Continuer'));
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 450));
          await tester.pump(const Duration(seconds: 1));
        }
      }
      expect(find.text('Ouvrir mon compte'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
