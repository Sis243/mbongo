import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/features/auth/data/auth_repository.dart';

class _Storage implements AppStorage {
  bool sessionCleared = false;
  bool bioCleared = false;
  @override
  Future<void> saveSession({required String accessToken, required String refreshToken, required Map<String, dynamic> user}) async {}
  @override
  Future<void> clearSession() async => sessionCleared = true;
  @override
  Future<void> clearBioCredentials() async => bioCleared = true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Client implements DioClient {
  bool fail = false;
  Map<String, dynamic>? sent;
  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    sent = body;
    if (fail) throw const ApiException('PIN incorrect');
    return path == '/auth/register' ? {'user': {'id': 'fictitious', 'name': 'Fictitious', 'phone': '+243100000000'}, 'tokens': {'accessToken': 'test', 'refreshToken': 'test'}} : {'success': true};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('registration carries the code and matching email to the server', () async {
    final client = _Client();
    await AuthRepository(client: client, storage: _Storage()).register(name: 'Fictitious', phone: '+243100000000', pin: '1234', otpCode: '123456', email: 'Owner@Example.test');
    expect(client.sent?['otpCode'], '123456');
    expect(client.sent?['email'], 'owner@example.test');
  });
  test(
      'PIN change clears the local session and saved biometric PIN after server success',
      () async {
    final storage = _Storage();
    final client = _Client();
    final repository = AuthRepository(client: client, storage: storage);
    await repository.changePin(currentPin: '1234', newPin: '5678');
    expect(client.sent, {'currentPin': '1234', 'newPin': '5678'});
    expect(storage.sessionCleared, isTrue);
    expect(storage.bioCleared, isTrue);
  });
  test('a refused PIN change does not pretend the change succeeded', () async {
    final storage = _Storage();
    final repository =
        AuthRepository(client: _Client()..fail = true, storage: storage);
    await expectLater(repository.changePin(currentPin: '0000', newPin: '5678'),
        throwsA(isA<ApiException>()));
    expect(storage.sessionCleared, isFalse);
    expect(storage.bioCleared, isFalse);
  });
}
