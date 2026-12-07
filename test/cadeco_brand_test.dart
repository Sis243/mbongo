import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/widgets/common/cadeco_brand.dart';

void main() {
  testWidgets('CADECO owns the slogan and the entrance settles',
      (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: CadecoBrand(color: Colors.blue)),
    ));
    expect(find.bySemanticsLabel('CADECO SA. Votre banque de proximité'),
        findsOneWidget);
    expect(tester.hasRunningAnimations, isTrue);
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    expect(tester.hasRunningAnimations, isFalse);
    expect(find.text('Votre banque de proximité'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('reduced motion presents the complete brand immediately',
      (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(disableAnimations: true),
        child: Scaffold(body: CadecoBrand()),
      ),
    ));
    expect(tester.hasRunningAnimations, isFalse);
    final opacities = tester.widgetList<Opacity>(find.byType(Opacity));
    expect(opacities.every((widget) => widget.opacity == 1), isTrue);
    expect(find.text('Votre banque de proximité'), findsOneWidget);
  });
}
