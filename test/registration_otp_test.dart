import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/widgets/auth/registration_otp_dialog.dart';

void main() {
  testWidgets(
      'registration requests a complete SMS code without creating a local success',
      (tester) async {
    String? result;
    await tester.pumpWidget(MaterialApp(
        home: Builder(
            builder: (context) => Scaffold(
                    body: TextButton(
                  onPressed: () async {
                    result = await showRegistrationOtpDialog(
                        context, '+243100000000');
                  },
                  child: const Text('Inscription'),
                )))));
    await tester.tap(find.text('Inscription'));
    await tester.pumpAndSettle();
    expect(find.text('Vérifier votre numéro'), findsOneWidget);
    expect(find.textContaining('+243100000000'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '12345');
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull);
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pump();
    await tester.tap(find.text('Vérifier et créer'));
    await tester.pumpAndSettle();
    expect(result, '123456');
  });
}
