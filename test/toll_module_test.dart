import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/features/toll/data/toll_api.dart';
import 'package:mbongo/screens/toll/toll_screen.dart';

class DemoTollApi extends TollApi {
  DemoTollApi({this.hideFirstResult = false, this.platform = false})
      : super(endpoint: 'http://127.0.0.1:3338');
  final bool hideFirstResult;
  final bool platform;
  @override
  bool get isPlatform => platform;
  bool logged = false, changed = false, opened = false;
  int charges = 0;
  String? pendingKey;
  final calls = <String>[];
  @override
  Future<void> restore() async {}
  @override
  Future<void> login(String phone, String password) async {
    logged = true;
  }

  @override
  Future<void> changePassword(String current, String next) async {
    changed = true;
  }

  @override
  Future<void> savePending(String operatorId, String key) async {
    pendingKey = key;
  }

  @override
  Future<String?> pending(String operatorId) async => pendingKey;
  @override
  Future<void> clearPending(String operatorId) async {
    pendingKey = null;
  }

  Map<String, dynamic> receipt() => {
        'id': 'attempt-demo',
        'ticket': 'DEMO-001',
        'shiftId': 'shift-demo',
        'company': 'Routes Démo CDF',
        'site': 'Poste fictif',
        'total': '5000.00',
        'amount': '5000.00',
        'fee': '0.00',
        'currency': 'CDF',
        'method': 'CASH',
        'paymentStatus': 'CONFIRMED',
        'settlementStatus': 'PENDING',
        'passageStatus': 'AVAILABLE',
        'receiptUrl': 'http://127.0.0.1:3118/peage/verifier/opaque-fictitious',
        'receiptReference': 'DEMO-RECEIPT',
        'confirmedAt': '2026-11-18T12:00:00Z',
        'timezone': 'Africa/Kinshasa'
      };
  @override
  Future<Map<String, dynamic>> call(String path,
      {Map<String, dynamic>? body, bool authenticated = true}) async {
    calls.add(path);
    if (path == 'auth/me') {
      if (!logged) throw const TollApiFailure('Connexion requise', 401);
      return {
        'operator': {
          'id': 'operator-demo',
          'name': 'Agent fictif',
          'phone': '+243000000010',
          'mustChangePassword': !changed,
          'roles': ['TOLL_AGENT'],
          'assignments': [
            {
              'siteId': 'site-demo',
              'site': {'name': 'Poste fictif'}
            }
          ]
        },
        'company': {
          'name': 'Routes Démo CDF',
          'currency': 'CDF',
          'address': 'Route du péage 10',
          'city': 'Kinshasa'
        },
        if (platform)
          'capabilities': {
            'workspaceMode': 'PLATFORM',
            'operationsEnabled': false
          }
      };
    }
    if (path == 'shifts' && body != null) {
      opened = true;
      return {'id': 'shift-demo'};
    }
    if (path == 'shifts') {
      return {
        'data': opened
            ? [
                {
                  'id': 'shift-demo',
                  'operatorId': 'operator-demo',
                  'siteId': 'site-demo',
                  'status': 'OPEN',
                  'site': {'name': 'Poste fictif'}
                }
              ]
            : []
      };
    }
    if (path == 'history') {
      return {
        'data': charges == 0 ? [] : [receipt()]
      };
    }
    if (path == 'tickets/lookup') {
      return {
        'id': 'ticket-demo',
        'reference': 'DEMO-001',
        'company': 'Routes Démo CDF',
        'site': 'Poste fictif',
        'total': '5000.00',
        'amount': '5000.00',
        'fee': '0.00',
        'currency': 'CDF',
        'digest': 'demo-digest',
        'methods': ['CASH', 'DEMO_DIGITAL']
      };
    }
    if (path == 'attempts') {
      expect(body!['cashReceived'], true);
      expect(body['method'], 'CASH');
      expect(body.containsKey('amount'), false);
      expect(body.containsKey('beneficiaryReference'), false);
      charges++;
      if (hideFirstResult) throw const TollApiFailure('Réponse réseau perdue');
      return receipt();
    }
    if (path.startsWith('attempts/by-key/')) return receipt();
    if (path == 'attempts/attempt-demo') return receipt();
    throw StateError('Unexpected fixture call: $path');
  }
}

Future<void> tapText(WidgetTester tester, String text) async {
  final f = find.text(text);
  await tester.ensureVisible(f.last);
  await tester.pumpAndSettle();
  await tester.tap(f.last);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
      'platform toll app shows its station and does not offer a fictional cash operation',
      (tester) async {
    tester.view.physicalSize = const Size(430, 1100);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = DemoTollApi(platform: true)
      ..logged = true
      ..changed = true;
    await tester.pumpWidget(MaterialApp(home: TollScreen(api: api)));
    await tester.pumpAndSettle();
    expect(find.text('Route du péage 10, Kinshasa'), findsOneWidget);
    expect(find.text('Ouvrir le service'), findsNothing);
    expect(api.charges, 0);
    expect(api.opened, false);
    expect(find.textContaining('DÉMONSTRATION'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  test('toll endpoint remains isolated from public services', () {
    for (final endpoint in [
      '',
      'http://mbongo-backend.vercel.app',
      'http://example.com',
      'http://localhost@public.example',
      'http://127.0.0.1:3338/private',
      'http://192.168.1.4?redirect=evil'
    ]) {
      expect(TollApi.allowedEndpoint(endpoint), false);
    }
    for (final endpoint in [
      'https://mbongo-backend.vercel.app',
      'http://127.0.0.1:3338',
      'http://10.0.2.2:3338',
      'http://192.168.1.4:3338',
      'https://localhost:3338'
    ]) {
      expect(TollApi.allowedEndpoint(endpoint), true);
    }
    expect(tollMoney('2250.50', 'CDF'), '2 250,50 CDF');
    expect(tollMoney('2.50', 'USD'), '2,50 USD');
  });
  for (final lost in [false, true]) {
    testWidgets(
        'dedicated toll flow enforces password, verified ticket and one payment; lost=$lost',
        (tester) async {
      tester.view.physicalSize = const Size(430, 1100);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final api = DemoTollApi(hideFirstResult: lost);
      await tester.pumpWidget(MaterialApp(home: TollScreen(api: api)));
      await tester.pumpAndSettle();
      await tester.enterText(
          find.widgetWithText(TextField, 'Téléphone'), '+243000000010');
      await tester.enterText(
          find.widgetWithText(TextField, 'Mot de passe'), 'temporary-fixture');
      await tapText(tester, 'Accéder au Péage');
      expect(find.text('Créer votre mot de passe'), findsOneWidget);
      expect(api.charges, 0);
      await tester.enterText(
          find.widgetWithText(TextField, 'Mot de passe temporaire'),
          'temporary-fixture');
      await tester.enterText(
          find.widgetWithText(
              TextField, 'Nouveau mot de passe (8 caractères minimum)'),
          'Individual-New-Password');
      await tapText(tester, 'Enregistrer et continuer');
      await tapText(tester, 'Ouvrir le service');
      expect(api.opened, true);
      await tapText(tester, 'Ticket');
      await tester.enterText(
          find.widgetWithText(
              TextField, 'Référence du ticket ou scanner du terminal'),
          'DEMO-001');
      await tapText(tester, 'Vérifier le ticket');
      expect(api.charges, 0);
      expect(find.text('Ticket vérifié · source fictive'), findsOneWidget);
      final button = find.widgetWithText(FilledButton, 'Confirmer le montant');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await tester.ensureVisible(find.byType(CheckboxListTile));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pumpAndSettle();
      await tapText(tester, 'Confirmer le montant');
      expect(api.charges, 1);
      expect(find.text('CONFIRMED'), findsOneWidget);
      expect(find.text('PENDING'), findsOneWidget);
      if (lost) {
        expect(api.calls.where((p) => p.startsWith('attempts/by-key/')).length,
            greaterThanOrEqualTo(1));
      }
      expect(tester.takeException(), isNull);
    });
  }
}
