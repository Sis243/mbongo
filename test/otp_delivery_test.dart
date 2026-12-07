import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/services/api_service.dart';

class _OtpClient implements DioClient {
  Map<String, dynamic> delivery = {'sent': false, 'via': 'none'};
  Map<String, dynamic>? requested;

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body,
      {bool auth = true}) async {
    expect(path, '/otp/request');
    expect(auth, isFalse);
    requested = body;
    return delivery;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _OtpClient client;

  setUp(() {
    client = _OtpClient();
    ApiService.setClientForTesting(client);
  });

  tearDown(() => ApiService.setClientForTesting(DioClient(AppStorage())));

  for (final purpose in ['register', 'login', 'reset']) {
    test('$purpose stops when no OTP delivery was accepted', () async {
      await expectLater(
          ApiService.requestOtp('+243100000000', purpose: purpose),
          throwsA(isA<ApiException>().having((e) => e.message, 'message',
              contains('Envoi du code impossible'))));
      expect(client.requested?['purpose'], purpose);
    });
  }

  test('missing delivery confirmation cannot advance to code entry', () async {
    client.delivery = {'via': 'sms'};
    await expectLater(ApiService.requestOtp('+243100000000'),
        throwsA(isA<ApiException>()));
  });

  for (final via in ['sms', 'email', 'sms+email']) {
    test('accepted $via delivery preserves the API response', () async {
      client.delivery = {'sent': true, 'via': via};
      expect(await ApiService.requestOtp('+243100000000'), client.delivery);
    });
  }
}
