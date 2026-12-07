import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/dio_client.dart';
import '../../features/auth/presentation/auth_notifier.dart';
import '../../core/utils/money.dart';

final businessWalletProvider =
    FutureProvider.autoDispose<Map<String, dynamic>>((ref) {
  final userId =
      ref.watch(authProvider.select((state) => state.valueOrNull?.id));
  if (userId == null) return Future.error(StateError('Session déconnectée'));
  return ref.read(dioClientProvider).get('/wallet/me');
});

/// A shared view of the real wallet used by the professional cash operations.
class BusinessWalletCard extends ConsumerWidget {
  const BusinessWalletCard({super.key, required this.agent});
  final bool agent;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = Theme.of(context).colorScheme;
    final wallet = ref.watch(businessWalletProvider);
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: colors.surfaceContainerLow,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                  color: colors.primaryContainer,
                  borderRadius: BorderRadius.circular(14)),
              child: Icon(Icons.account_balance_wallet_outlined,
                  color: colors.onPrimaryContainer, size: 22)),
          const SizedBox(width: 12),
          Expanded(
              child: Text(agent ? 'Mon solde agent' : 'Mon portefeuille',
                  style: Theme.of(context)
                      .textTheme
                      .titleMedium
                      ?.copyWith(fontWeight: FontWeight.w800))),
          IconButton(
              tooltip: 'Actualiser les soldes',
              onPressed: () => ref.invalidate(businessWalletProvider),
              icon: const Icon(Icons.refresh_rounded)),
        ]),
        const SizedBox(height: 18),
        wallet.when(
          loading: () => const LinearProgressIndicator(),
          error: (_, __) => Text(
              'Soldes indisponibles. Actualisez pour réessayer.',
              style: TextStyle(color: colors.error)),
          data: (data) => Wrap(spacing: 28, runSpacing: 14, children: [
            for (final entry in [('CDF', 'balance'), ('USD', 'usdBalance')])
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(entry.$1,
                    style: TextStyle(
                        color: colors.onSurfaceVariant,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.4)),
                const SizedBox(height: 4),
                Text(
                    Money.format(
                        double.tryParse('${data[entry.$2]}') ?? 0, entry.$1),
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800, letterSpacing: -0.5)),
              ]),
          ]),
        ),
        const SizedBox(height: 18),
        Divider(height: 1, color: colors.outlineVariant),
        const SizedBox(height: 12),
        Text(
            agent
                ? 'Le dépôt débite ce solde. Un retrait validé le recharge du montant remis en espèces.'
                : 'Suivez vos encaissements et retrouvez chaque paiement dans votre historique.',
            style: TextStyle(
                color: colors.onSurfaceVariant, fontSize: 12, height: 1.5)),
      ]),
    );
  }
}
