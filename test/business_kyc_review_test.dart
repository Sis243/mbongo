import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/screens/business/business_account_screen.dart';
import 'package:mbongo/screens/profile/kyc_status_screen.dart';
import 'package:mbongo/services/api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _KycClient implements DioClient {
  static const reason =
      'Selfie : le nom et le numéro sur la feuille sont illisibles. Reprenez une photo nette.';
  @override
  Future<Map<String, dynamic>> get(String path) async {
    expect(path, '/kyc/me');
    return {
      'status': 'REJECTED',
      'documentType': 'PASSPORT',
      'rejectionReason': reason
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  tearDown(() => ApiService.setClientForTesting(DioClient(AppStorage())));

  testWidgets(
      'client is the default and unconfigured professional roles stay locked',
      (tester) async {
    await tester.pumpWidget(ProviderScope(overrides: [
      businessAccountsProvider.overrideWith((ref) async => {
            'roles': ['CLIENT'],
            'applications': [],
            'policies': []
          }),
    ], child: const MaterialApp(home: BusinessAccountScreen())));
    await tester.pumpAndSettle();
    expect(find.text('Client : votre compte principal'), findsOneWidget);
    expect(find.byIcon(Icons.lock_outline), findsNWidgets(2));
    expect(find.text('Préparer mon dossier'), findsNothing);
    expect(find.text('Accéder à mon espace validé'), findsNothing);
    expect(find.textContaining('La direction doit publier'), findsNWidgets(2));
  });

  testWidgets('pending application exposes no professional access or upload',
      (tester) async {
    await tester.pumpWidget(ProviderScope(overrides: [
      businessAccountsProvider.overrideWith((ref) async => {
            'roles': ['CLIENT'],
            'applications': [
              {'role': 'AGENT', 'status': 'SUBMITTED'}
            ],
            'policies': []
          }),
    ], child: const MaterialApp(home: BusinessAccountScreen())));
    await tester.pumpAndSettle();
    expect(find.text('Dossier en attente de la direction'), findsOneWidget);
    expect(find.text('Accéder à mon espace validé'), findsNothing);
    expect(find.byIcon(Icons.attach_file), findsNothing);
  });

  testWidgets('customer sees the full precise KYC rejection cause',
      (tester) async {
    ApiService.setClientForTesting(_KycClient());
    await tester.pumpWidget(const MaterialApp(home: KycStatusScreen()));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    await tester.scrollUntilVisible(
        find.text('À corriger dans votre dossier'), 250,
        scrollable: find.byType(Scrollable).first);
    expect(find.text('À corriger dans votre dossier'), findsOneWidget);
    expect(find.text(_KycClient.reason), findsOneWidget);
    expect((await SharedPreferences.getInstance()).getKeys(), isNotEmpty);
  });
}
