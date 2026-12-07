import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/toll/data/toll_api.dart';
import 'package:mbongo/screens/login_screen.dart';
import 'package:mbongo/screens/forgot_pin_screen.dart';
import 'toll_module_test.dart' show DemoTollApi;

class CustomerAuth extends AuthNotifier {
  String? submittedPin;
  bool reject = false;
  @override
  Future<AppUser?> build() async => null;
  @override
  Future<void> login({required String phone, required String pin}) async {
    submittedPin = pin;
    if (reject) throw const ApiException('PIN incorrect', statusCode: 401);
  }
}

class OperatorApi extends DemoTollApi {
  bool reject = false;
  @override
  Future<void> logout() async => logged = false;
  @override
  Future<void> login(String phone, String password) async {
    if (reject) throw const TollApiFailure('Identifiants invalides', 401);
    await super.login(phone, password);
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });
  testWidgets('restores registration and PIN recovery instead of the administrator notice', (tester) async {
    tester.view.physicalSize = const Size(430, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(overrides: [
      authProvider.overrideWith(CustomerAuth.new),
      tollApiProvider.overrideWithValue(OperatorApi()),
    ], child: const MaterialApp(home: LoginScreen())));
    for (var i = 0; i < 8; i++) { await tester.pump(const Duration(milliseconds: 100)); }
    expect(find.text("Pas encore de compte ? S'inscrire"), findsOneWidget);
    expect(find.textContaining('contactez votre administration'), findsNothing);
    await tester.ensureVisible(find.text('Code PIN oublié ?'));
    await tester.tap(find.text('Code PIN oublié ?'));
    for (var i = 0; i < 6; i++) { await tester.pump(const Duration(milliseconds: 100)); }
    expect(find.byType(ForgotPinScreen), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  for (final mode in [
    'customer',
    'operator',
    'numeric operator',
    'customer refused',
    'revoked',
    'refused'
  ]) {
    testWidgets('common login routes authenticated access: $mode',
        (tester) async {
      tester.view.physicalSize = const Size(430, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final auth = CustomerAuth()..reject = mode == 'numeric operator' || mode == 'customer refused';
      final api = OperatorApi()..reject = mode == 'refused' || mode == 'customer refused';
      await tester.pumpWidget(ProviderScope(
        overrides: [
          authProvider.overrideWith(() => auth),
          tollApiProvider.overrideWithValue(api),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ));
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('Espace Péage'), findsNothing);
      await tester.enterText(
          find.widgetWithText(TextField, 'Numéro de téléphone'), '0812345678');
      await tester.enterText(
          find.widgetWithText(TextField, 'Mot de passe ou code PIN'),
          mode == 'customer' || mode == 'customer refused'
              ? '1234'
              : mode == 'numeric operator'
                  ? '12345678'
                  : 'Chosen-8');
      await tester.tap(find.text('Se connecter'));
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      if (mode == 'customer') {
        expect(auth.submittedPin, '1234');
        expect(api.logged, false);
      } else if (mode == 'operator' ||
          mode == 'numeric operator' ||
          mode == 'revoked') {
        expect(auth.submittedPin,
            mode == 'numeric operator' ? '12345678' : isNull);
        expect(find.text('Créer votre mot de passe'), findsOneWidget);
        expect(api.charges, 0);
        if (mode == 'revoked') {
          api.logged = false;
          tester.binding
              .handleAppLifecycleStateChanged(AppLifecycleState.inactive);
          tester.binding
              .handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        } else {
          await tester.tap(find.byTooltip('Déconnexion Péage'));
        }
        for (var i = 0; i < 8; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(find.text('Se connecter'), findsOneWidget);
        expect(find.text('Accéder au Péage'), findsNothing);
      } else if (mode == 'customer refused') {
        expect(find.text('Numéro ou code PIN incorrect.'), findsOneWidget);
        expect(find.text('Identifiants invalides'), findsNothing);
      } else {
        expect(find.text('Identifiants invalides'), findsOneWidget);
        expect(find.text('Créer votre mot de passe'), findsNothing);
        expect(auth.submittedPin, isNull);
      }
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 5));
    });
  }
}
