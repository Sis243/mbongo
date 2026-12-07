import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/models/cash_agent_option.dart';
import 'package:mbongo/services/auth_service.dart';
import 'package:mbongo/services/profile_photo_service.dart';
import 'package:mbongo/services/kyc_guard_service.dart';
import 'package:mbongo/services/api_service.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/widgets/common/cash_agent_search.dart';
import 'package:mbongo/widgets/wallet/wallet_balances_panel.dart';
import 'package:mbongo/screens/withdrawal_code/withdrawal_code_screen.dart';
import 'package:mbongo/screens/profile/kyc_status_screen.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

class _WithdrawalApi implements DioClient {
  Map<String, dynamic>? body;
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> data,
      {bool auth = true}) async {
    if (path == '/transactions/withdrawal-code/quote') {
      return {
        'amount': data['amount'],
        'currency': data['currency'],
        'fee': 0.25,
        'total': (data['amount'] as num) + 0.25,
      };
    }
    expect(path, '/transactions/withdrawal-code/generate');
    expect(data['expectedFee'], 0.25);
    expect(data['idempotencyKey'], isNotEmpty);
    body = data;
    return {
      'status': 'PENDING',
      'fee': 0.25,
      'total': (data['amount'] as num) + 0.25,
      'code': '123456',
      'amount': data['amount'],
      'currency': data['currency'],
      'expiresAt':
          DateTime.now().add(const Duration(hours: 2)).toIso8601String()
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _ReviewedKyc implements DioClient {
  final String status;
  _ReviewedKyc(this.status);
  @override
  Future<Map<String, dynamic>> get(String path) async => {
        'status': status,
        'rejectionReason': 'Selfie : le nom sur la feuille est illisible.'
      };
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));
  tearDown(() => ApiService.setClientForTesting(DioClient(AppStorage())));
  test('avatar survives picker cache removal and never verifies identity',
      () async {
    final dir = await Directory.systemTemp.createTemp('mbongo-photo-qa-');
    final input = File('${dir.path}/picker.png');
    await input.writeAsBytes(base64Decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaGAAAAEEAIFw9selAAAAAElFTkSuQmCC'));
    final saved =
        await ProfilePhotoService.save(XFile(input.path), directory: dir);
    await input.delete();
    expect(await saved.exists(), isTrue);
    expect(await AuthService.getProfileImagePath(), saved.path);
    expect(await AuthService.isProfilePhotoVerified(), isFalse);
    await saved.delete();
    await saved.parent.delete();
    await dir.delete();
  });
  for (final status in ['APPROVED', 'REJECTED']) {
    test(
        'reviewed KYC $status forgets captured fields and files but keeps status and cause',
        () async {
      await AuthService.setKycSelfiePath('/private/selfie.jpg');
      await AuthService.setKycDocumentFrontPath('/private/front.jpg');
      await AuthService.setKycDocumentBackPath('/private/back.jpg');
      await AuthService.setKycDocumentNumber('PRIVATE-NUMBER');
      await AuthService.setKycSheetName('PRIVATE-SHEET');
      ApiService.setClientForTesting(_ReviewedKyc(status));
      expect(await KycGuardService.syncRemoteStatus(),
          status == 'APPROVED' ? 'valide' : 'refuse');
      expect(await AuthService.getKycSelfiePath(), isNull);
      expect(await AuthService.getKycDocumentFrontPath(), isNull);
      expect(await AuthService.getKycDocumentBackPath(), isNull);
      expect(await AuthService.getKycDocumentNumber(), '');
      expect(await AuthService.getKycSheetName(), '');
      expect(await AuthService.getKycRefusalReason(), contains('Selfie'));
    });
  }
  testWidgets('CDF and USD both show two decimal places', (tester) async {
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: WalletBalancesPanel(
                cdfBalance: 2250,
                usdBalance: 1,
                visible: true,
                loading: false,
                onToggleVisibility: () {}))));
    expect(find.text('2 250,00'), findsOneWidget);
    expect(find.text('1,00'), findsOneWidget);
  });
  testWidgets('registered agent can be found by name, phone and agent code',
      (tester) async {
    const agents = [
      CashAgentOption(
          id: 'a',
          code: 'AG-001',
          name: 'Marie',
          phone: '+243810000001',
          dailyCashInLimit: 5000,
          dailyCashOutLimit: 5000),
      CashAgentOption(
          id: 'b',
          code: 'AG-002',
          name: 'Paul',
          phone: '+243820000002',
          dailyCashInLimit: 5000,
          dailyCashOutLimit: 5000)
    ];
    CashAgentOption? chosen;
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: CashAgentSearch(
                agents: agents,
                selected: null,
                onChanged: (a) => chosen = a))));
    for (final query in ['Marie', '0810000001', 'AG-001']) {
      await tester.enterText(find.byType(TextField), query);
      await tester.pump();
      expect(find.byKey(const ValueKey('cash-agent-a')), findsOneWidget);
      expect(find.byKey(const ValueKey('cash-agent-b')), findsNothing);
    }
    await tester.tap(find.byKey(const ValueKey('cash-agent-a')));
    expect(chosen?.id, 'a');
  });
  testWidgets(
      'agent withdrawal confirms the chosen agent and sends cents without a transfer',
      (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    FlutterSecureStorage.setMockInitialValues(
        {'mb_bio_phone': '000', 'mb_bio_pin': '1234'});
    final api = _WithdrawalApi();
    const agent = CashAgentOption(
        id: 'chosen',
        code: 'AG-001',
        name: 'Marie',
        phone: '+243810000001',
        dailyCashInLimit: 5000,
        dailyCashOutLimit: 5000);
    await tester.pumpWidget(ProviderScope(
        overrides: [dioClientProvider.overrideWithValue(api)],
        child: const MaterialApp(
            home: WithdrawalCodeScreen(initialAmount: 1250.75, agent: agent))));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Envoyer à (optionnel)'), findsNothing);
    await tester.ensureVisible(find.text('Générer le code'));
    await tester.tap(find.text('Générer le code'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.body, isNull);
    expect(find.text('Agent enregistré'), findsOneWidget);
    await tester.enterText(
        find.widgetWithText(TextField, 'Code PIN de confirmation'), '1234');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.ensureVisible(find.text('Confirmer'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Confirmer'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.body, containsPair('amount', 1250.75));
    expect(api.body, containsPair('currency', 'CDF'));
    expect(api.body, containsPair('agentId', 'chosen'));
    expect(api.body, containsPair('expectedFee', 0.25));
    expect(find.text('CDF 1\u202f250,75'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  for (final status in ['APPROVED', 'REJECTED']) {
    testWidgets(
        'reviewed status $status never exposes identity photos or number',
        (tester) async {
      await AuthService.setKycDocumentNumber('PRIVATE-ID-NUMBER');
      await AuthService.setKycSheetName('PRIVATE-SHEET-NAME');
      ApiService.setClientForTesting(_ReviewedKyc(status));
      await tester.pumpWidget(const MaterialApp(home: KycStatusScreen()));
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 150));
      }
      expect(find.text('Numero'), findsNothing);
      expect(find.text('Feuille'), findsNothing);
      expect(find.text('Selfie'), findsNothing);
      expect(find.text('Recto'), findsNothing);
      expect(find.text('Verso'), findsNothing);
      expect(find.text('PRIVATE-ID-NUMBER'), findsNothing);
      expect(find.text('PRIVATE-SHEET-NAME'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
