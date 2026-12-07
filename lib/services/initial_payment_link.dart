import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'payment_link_session.dart';

/// Preserve the launch intent before authentication and splash navigation.
class InitialPaymentLink {
  static String? location;
  static Future<void> initialize() async {
    location = null;
    String? raw;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      try {
        raw = await const MethodChannel('com.mbongo.app/security')
            .invokeMethod<String>('initialPaymentLink')
            .timeout(const Duration(seconds: 2));
      } catch (_) {/* Other platforms and older native shells use the route. */}
    }
    raw ??= WidgetsBinding.instance.platformDispatcher.defaultRouteName;
    final id = paymentLinkId(raw);
    if (id != null) {
      location = Uri(path: '/pay', queryParameters: {'id': id}).toString();
    }
  }
}
