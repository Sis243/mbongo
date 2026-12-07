import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/dio_client.dart';
import '../auth/presentation/auth_notifier.dart';

/// Refreshes professional access from the server for the signed-in account.
/// A session or a cached user profile never grants a professional role.
final businessAccessProvider =
    FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final userId =
      ref.watch(authProvider.select((state) => state.valueOrNull?.id));
  if (userId == null) {
    return {
      'roles': ['CLIENT'],
      'applications': <Map<String, dynamic>>[]
    };
  }
  final access =
      await ref.read(dioClientProvider).get('/business-applications/me');
  if (access['roles'] is! List ||
      !(access['roles'] as List).contains('CLIENT')) {
    throw StateError(
        'Les accès professionnels reçus sont incomplets. Réessayez.');
  }
  return access;
});

final selectedBusinessSpaceProvider = StateProvider.autoDispose<String?>((ref) {
  ref.watch(authProvider.select((state) => state.valueOrNull?.id));
  return null;
});

List<String> approvedBusinessRoles(Map<String, dynamic> access) {
  final roles = (access['roles'] as List? ?? const []).whereType<String>();
  return [
    'CLIENT',
    if (roles.contains('AGENT')) 'AGENT',
    if (roles.contains('MERCHANT')) 'MERCHANT'
  ];
}
